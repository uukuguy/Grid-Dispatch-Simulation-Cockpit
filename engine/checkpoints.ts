import type { Frame } from './episode'
import type { Criterion, objective } from './objective'
import type { Scenario } from './scenario'

export type Stamp = { v: number; t: number }
export const stamp = (frame: Frame): Stamp => ({ v: frame.s.v, t: frame.s.t })
export type Checkpoint = {
  id: string
  title: string
  anchor?: Stamp
  live: boolean
  missed?: boolean
  reading?: string
}
type Task = ReturnType<typeof objective>

// A first verified observation persists across a second outage. The current
// state, separately, can lapse. Only the current state may award a hold star.
export function checkpoints(sc: Scenario, task: Task) {
  const anchors = new Map<string, Stamp>()
  const { rubric, authority, course } = sc
  const pair = rubric?.kind === 'pair' ? rubric : undefined
  const gated = course.id === 'sequence' || rubric?.kind === 'restore'
  const electrical: Criterion[] = []
  if (task?.target) {
    const half = Math.ceil(task.target * 5) / 10
    electrical.push({
      label: '爬坡过半 · 本地增发 ≥ ' + half.toFixed(1) + ' MW',
      ok: (f) => task.delta(f) >= half,
      read: (f) => '本地增发 ' + task.delta(f).toFixed(1) + ' MW',
    })
  }
  if (pair) {
    electrical.push({
      label: '参与组符合调度计划',
      ok: (f) =>
        f.s.agc.enabled &&
        Object.values(f.s.agc.weights).filter((w) => w > 0).length === pair.units.length &&
        pair.units.every((id) => f.s.agc.weights[(authority?.prefix ?? '') + id] > 0),
      read: (f) =>
        f.s.agc.enabled
          ? Object.values(f.s.agc.weights).filter((w) => w > 0).length + ' 台参与'
          : '当前未投入',
    })
  }
  if (task && !gated) electrical.push(...task.steps)
  if (!task && !gated) {
    if (course.id === 'reserve')
      electrical.push({
        label: '恢复可调备用 ≥ ' + sc.config.limits.reserve + ' MW',
        ok: (f) => !f.m.summary.reserveLow,
        read: (f) => '上调备用 ' + (f.m.summary.reserve?.toFixed(1) ?? '—') + ' MW',
      })
    else if (course.id === 'section' || course.id === 'storm')
      electrical.push({
        label: '重要负荷恢复供电',
        ok: (f) => !f.m.summary.important,
        read: (f) => '重要负荷失供 ' + f.m.summary.important.toFixed(1) + ' MW',
      })
    else
      electrical.push({
        label: '解除主网过载',
        ok: (f) => !f.m.summary.hot,
        read: (f) => '最高负载率 ' + (f.m.summary.peak?.toFixed(1) ?? '—') + '%',
      })
  }
  function reach(key: string, f: Frame) {
    if (!anchors.has(key)) anchors.set(key, stamp(f))
  }
  const current = new Set<string>()
  function verify(f: Frame, ordered: number, settled: boolean, streak: boolean) {
    current.clear()
    const m = f.m.summary
    if (!m.valid || m.unverified || m.unknown) return
    // The telemetry event blanks a bus voltage. It doesn't erase measured
    // breaker positions or MW. A gap still interrupts the verified hold.
    const measure = (key: string, value: boolean) => {
      if (!value) return
      reach(key, f)
      current.add(key)
    }
    if (gated) {
      const id = (authority?.prefix ?? '') + (rubric?.kind === 'restore' ? rubric.line : 'L24')
      const line = f.m.network.edges.find((e) => e.id === id)
      measure('first-end', ordered >= 1 && !!line?.positions[0] && !line.unavailable)
      measure('both-ends', ordered === 2 && !!line?.positions.every(Boolean) && !line.unavailable)
    }
    electrical.forEach((c, i) => measure('criterion-' + i, c.ok(f)))
    measure('supply', !m.unserved)
    measure('safe', settled)
    measure('hold', streak)
  }
  function finish(
    f: Frame,
    response: Stamp | undefined,
    missed: boolean,
    dispatched: Stamp | undefined,
    required: number,
    full: boolean,
    complete: boolean
  ) {
    const list: Checkpoint[] = []
    const add = (id: string, title: string, reading?: string) => {
      list.push({ id, title, anchor: anchors.get(id), live: current.has(id), reading })
    }
    const oneShot = (id: string, title: string, anchor?: Stamp, missed = false) =>
      list.push({ id, title, anchor, live: !!anchor, missed })
    const transfer = rubric?.kind === 'transfer'
    if (!pair && !task?.target && !transfer)
      oneShot(
        'response',
        sc.training ? '首个扰动 ' + sc.training.response + ' 秒内确认' : '及时确认首个扰动',
        response,
        missed
      )
    oneShot('dispatch', '首项调度变更生效', dispatched)
    if (transfer) oneShot('alternate', '检修退出前备用路径已接通', response)
    if (gated) {
      add('first-end', '按票完成首端送电')
      add('both-ends', '按序完成双端复电')
    }
    const m = f.m.summary
    const known = m.valid && !m.unknown && !m.unverified
    electrical.forEach((c, i) => add('criterion-' + i, c.label, !known ? '量测待核' : c.read(f)))
    add('supply', '核实全网供电', known ? '失供 ' + m.unserved.toFixed(1) + ' MW' : '供电待核')
    add(
      'safe',
      '消除越限与调节缺额',
      Object.values(f.s.physical.missing).some(Boolean) ? '电压待核' : undefined
    )
    add('hold', '连续复稳 ' + required + ' 秒')
    oneShot('handover', '满足全部条件交班', full ? stamp(f) : undefined, complete && !full)
    return {
      list,
      reached: list.filter((p) => p.anchor).length,
      gap: Object.values(f.s.physical.missing).some(Boolean),
      lost: list.filter((p) => p.anchor && !p.live).length,
    }
  }
  return { verify, finish }
}
