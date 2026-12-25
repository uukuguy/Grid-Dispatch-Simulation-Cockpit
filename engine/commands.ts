import { z } from 'zod'
import { blocked } from './authority'
import type { Grid } from './model'
import type { Controls, Alarm } from './instruments'
import { interlocked } from './instruments'
import { SUPPLIED, UNVERIFIED, type PowerResult } from './power'
import type { Scenario, Disturbance } from './scenario'

const asset = z.string().min(1).max(80)
const intent = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('switch'), target: asset, closed: z.boolean() }).strict(),
  z.object({ kind: z.literal('generator'), target: asset, mw: z.number() }).strict(),
  z.object({ kind: z.literal('voltage'), target: asset, pu: z.number() }).strict(),
  z
    .object({
      kind: z.literal('agc'),
      target: z.literal('AGC'),
      enabled: z.boolean(),
      mw: z.number().nonnegative(),
      weights: z.record(asset, z.number().min(0).max(1000)),
    })
    .strict(),
  z.object({ kind: z.literal('dc'), target: asset, mw: z.number().nonnegative() }).strict(),
  z.object({ kind: z.literal('ack'), target: asset }).strict(),
])
export const CommandSchema = z
  .object({
    id: z.string().regex(/^[\w.-]{1,80}$/),
    version: z.number().int().nonnegative(),
    intent,
    reason: z.string().max(200).default(''),
    ticket: z.string().max(50).default(''),
  })
  .strict()
export type Command = z.infer<typeof CommandSchema>
export type Intent = Command['intent']
export type Receipt = {
  command: Command
  actor: string
  wall: string
  at: number
  due: number | null
  effective: number | null
  status: 'rejected' | 'pending' | 'executed' | 'failed'
  message: string
  version: number
  eventId: string
}
export type AGC = {
  enabled: boolean
  mw: number
  weights: Record<string, number>
  shortfall: number
  tracking: number | null
}
export type State = {
  t: number
  v: number
  speed: number
  phase: 'paused' | 'running' | 'finished' | 'truncated' | 'exception'
  physical: Controls
  alarms: Alarm[]
  agc: AGC
  pending: Receipt[]
  loadScale: number
  injected: Disturbance[]
  cursor: number
  interval?: { elapsed: number; past: Record<string, { p: number; target: number; online: boolean }> }
  weather: { temp: number; wind: number }
  timers: Record<string, number>
  lastEvent: string
  controlAt: number
}
export function describe(grid: Grid, i: Intent) {
  const name = grid.name(i.target)
  switch (i.kind) {
    case 'switch':
      return name + ' · ' + (i.closed ? '合闸' : '分闸')
    case 'voltage':
      return name + ' · 机端电压目标 ' + i.pu.toFixed(3) + ' pu'
    case 'generator':
    case 'dc':
      return name + ' → ' + i.mw.toFixed(1) + ' MW'
    case 'agc':
      return i.enabled ? '投入简化 AGC · ' + i.mw.toFixed(1) + ' MW' : '退出简化 AGC'
    case 'ack':
      return '确认告警'
  }
}
export const ended = (s: State) => s.phase === 'finished' || s.phase === 'truncated'
export function validate(g: Grid, sc: Scenario, s: State, r: PowerResult, c: Command, execution = false) {
  const i = c.intent,
    p = s.physical,
    k = i.target
  if (ended(s)) return '演练已结束'
  if (!execution && c.version !== s.v) return '状态版本已变化，请核对后重新下令'
  if (i.kind === 'ack') {
    const a = s.alarms.find((a) => a.id === k)
    return !a ? '告警已解除' : a.acked !== null ? '告警已确认' : ''
  }
  if (
    !execution &&
    s.pending.some((a) => {
      const other = a.command.intent
      return (
        other.target === k ||
        (other.kind === 'agc' && i.kind === 'generator') ||
        (other.kind === 'generator' && i.kind === 'agc')
      )
    })
  )
    return '设备有待执行命令'
  const boundary =
    i.kind === 'agc'
      ? Object.entries(i.weights)
          .filter(([, w]) => w > 0)
          .map(([u]) => blocked(sc.authority, u))
          .find(Boolean)
      : blocked(sc.authority, k)
  if (boundary) return boundary
  const lock = interlocked(g, p, k)
  if (lock) return lock
  if (i.kind === 'switch') {
    const [id, end, extra] = k.split(':')
    const e = g.edge(id)
    if (
      !e ||
      extra !== undefined ||
      e.kind === 'transformer' ||
      (e.kind === 'line' && end !== 'T' && end !== 'F') ||
      (e.kind === 'coupler' && end !== undefined)
    )
      return '仅支持线路端断路器或母联'
    if (i.closed && p.unavailable[id]) return '设备故障未释放，禁止合闸'
    if (!p.opened[k] === i.closed) return '开关已在目标位置'
    const completing = e.kind === 'coupler' || !p.opened[id + (end === 'F' ? ':T' : ':F')]
    if (
      i.closed &&
      completing &&
      r.component[e.a] !== r.component[e.b] &&
      (r.supply[e.a] === UNVERIFIED || r.supply[e.b] === UNVERIFIED)
    )
      return '无法验证孤岛同期条件，禁止并列'
  } else if (i.kind === 'generator' || i.kind === 'voltage') {
    const gen = g.model.generators.find((u) => u.id === k)
    if (!gen || !p.units[k].online || r.supply[g.busIndex.get(gen.bus)!] !== SUPPLIED)
      return '机组离线或在未验证孤岛'
    if (i.kind === 'voltage') {
      const band = gen.voltageControl
      if (!band) return '该机组未配置机端调压'
      if (!r.valid) return '电气结果未知，暂不能调整电压'
      if (i.pu < band.min || i.pu > band.max) return '目标超出机端调压范围'
      if (Math.abs(i.pu * 1000 - Math.round(i.pu * 1000)) > 1e-8) return '电压目标以 0.001 pu 为步长'
      if (Math.abs((p.units[k].voltageTarget ?? gen.vm) - i.pu) < 1e-8) return '机端电压已设为该目标'
      return ''
    }
    if (s.agc.enabled && s.agc.weights[k] > 0) return '机组由简化 AGC 控制，请先退出参与'
    if (i.mw < gen.min || i.mw > p.units[k].cap) return '目标超出机组可调范围'
  } else if (i.kind === 'dc') {
    const line = g.model.dc.find((d) => d.id === k)
    if (!line || !p.dc[k].online || p.unavailable[k]) return '直流不可用'
    if ([line.from, line.to].some((b) => r.supply[g.busIndex.get(b)!] !== SUPPLIED))
      return '换流站无有效参考电源'
    if (i.mw > line.limit) return '直流计划超过额定上限'
  } else if (i.kind === 'agc') {
    if (Object.keys(i.weights).some((id) => !g.model.generators.some((u) => u.id === id)))
      return '参与机组映射无效'
    const chosen = g.model.generators.filter((u) => i.weights[u.id] > 0)
    if (
      i.enabled &&
      (!chosen.length ||
        chosen.some(
          (u) =>
            !p.units[u.id].online || interlocked(g, p, u.id) || r.supply[g.busIndex.get(u.bus)!] !== SUPPLIED
        ))
    )
      return '请选择在线、可控的参与机组'
  }
  return ''
}
export function delay(g: Grid, c: Scenario['config'], i: Intent) {
  switch (i.kind) {
    case 'switch':
      return i.target.includes(':') ? c.breakerDelay : c.couplerDelay
    case 'generator':
    case 'voltage':
      return g.model.generators.find((u) => u.id === i.target)!.delay
    case 'dc':
      return g.model.dc.find((d) => d.id === i.target)!.delay
    case 'agc':
      return c.agcDelay
    case 'ack':
      return 0
  }
}
// Water-filling by participation factor. Saturated units leave the active set.
export function allocate(g: Grid, s: State, r: PowerResult) {
  const a = s.agc,
    p = s.physical
  if (!a.enabled) {
    a.shortfall = 0
    a.tracking = null
    return
  }
  let active = g.model.generators.filter(
    (u) =>
      a.weights[u.id] > 0 &&
      p.units[u.id].online &&
      !interlocked(g, p, u.id) &&
      r.supply[g.busIndex.get(u.bus)!] === SUPPLIED
  )
  let diff = a.mw - active.reduce((sum, u) => sum + p.units[u.id].p, 0)
  a.tracking = diff
  for (const u of active) p.units[u.id].target = p.units[u.id].p
  while (active.length && Math.abs(diff) > 1e-7) {
    const total = active.reduce((sum, u) => sum + a.weights[u.id], 0),
      pending = diff
    active = active.filter((u) => {
      const d = p.units[u.id],
        next = d.target + (pending * a.weights[u.id]) / total
      const limited = Math.max(u.min, Math.min(d.cap, next))
      diff -= limited - d.target
      d.target = limited
      return next === limited
    })
  }
  a.shortfall = Math.abs(diff) > 1e-5 ? diff : 0
}
