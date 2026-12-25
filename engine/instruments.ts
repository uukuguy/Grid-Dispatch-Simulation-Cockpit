import type { Grid, Group } from './model'
import type { Physical, PowerResult } from './power'
import { DARK, UNVERIFIED, SUPPLIED, positions, scaleAt } from './power'
import type { Scenario } from './scenario'

export type Level = 'critical' | 'warning' | 'info'
export type Warning = { id: string; level: Level; target: string; text: string }
export type Alarm = Warning & { since: number; acked: number | null; origin: number }
export type Controls = Physical & { locked: Record<string, boolean>; missing: Record<string, boolean> }
const number = (x: number | null) => (Number.isFinite(x) ? x : null)
export function interlocked(g: Grid, s: Controls, key: string) {
  const equipment = key.split(':')[0]
  if (g.initial.tagged.some((k) => k === equipment || k === key)) return '检修挂牌'
  if (g.initial.local.some((k) => k === equipment || k === key) || s.locked[key] || s.locked[equipment])
    return '远方控制不可用'
  return ''
}
export function page(g: Grid, s: Controls, r: PowerResult, group: Group) {
  const buses = group.buses.map((i) => {
    const b = g.buses[i],
      miss = !!s.missing[b.id]
    return {
      ...b,
      vm: miss ? null : number(r.vm[i]),
      angle: miss ? null : number(r.angle[i]),
      demand: b.demand * scaleAt(s, b.region),
      supply: r.supply[i],
      missing: miss,
    }
  })
  const edges = group.edges.map((k) => {
    const e = g.edges[k]
    return {
      id: e.id,
      name: e.name,
      from: e.from,
      to: e.to,
      kind: e.kind,
      rate: e.rate,
      km: e.km,
      positions: positions(e, s),
      unavailable: !!s.unavailable[e.id],
      locks: [interlocked(g, s, e.kind === 'line' ? e.id + ':F' : e.id), interlocked(g, s, e.id + ':T')],
      p: number(r.p[k]),
      q: number(r.q[k]),
      pt: number(r.pt[k]),
      qt: number(r.qt[k]),
      loading: number(r.loading[k]),
    }
  })
  return { id: group.id, zone: group.zone, pattern: group.pattern, buses, edges }
}
export type NetworkPage = ReturnType<typeof page>
export type BusView = NetworkPage['buses'][number]
export type EdgeView = NetworkPage['edges'][number]
export type Meter = ReturnType<typeof meters>
export type Summary = Meter['summary']
export function meters(g: Grid, s: Controls, r: PowerResult, cfg: Scenario['config']) {
  const warnings: Warning[] = []
  const warn = (id: string, level: Level, target: string, text: string) =>
    warnings.push({ id, level, target, text })
  const lim = cfg.limits
  const zones: Record<
    string,
    {
      demand: number
      unserved: number
      unknown: number
      min: number | null
      max: number | null
      count: number
      groups: number
    }
  > = {}
  const islands = new Set<number>(),
    unverified = new Set<number>()
  let demand = 0,
    unserved = 0,
    unknown = 0,
    important = 0,
    peak = 0,
    peakId = '',
    minV = Infinity,
    maxV = 0,
    voltageCount = 0,
    voltageExcess = 0,
    hot = 0,
    heatExcess = 0
  for (const i of g.main.buses)
    zones[g.buses[i].id] = { demand: 0, unserved: 0, unknown: 0, min: null, max: null, count: 0, groups: 0 }
  for (const group of g.groups.values()) if (group.zone) zones[group.zone].groups++
  const badVoltage = new Map<string, { id: string; count: number; excess: number; value: number }>()
  for (let i = 0; i < g.buses.length; i++) {
    const b = g.buses[i],
      mw = b.demand * scaleAt(s, b.region),
      zone = zones[b.zone]
    demand += mw
    zone.demand += mw
    zone.count++
    const v = r.vm[i]
    if (r.supply[i] === DARK) {
      unserved += mw
      islands.add(r.component[i])
      zone.unserved += mw
      if (b.critical) important += mw
    } else if (r.supply[i] === UNVERIFIED || !r.valid) {
      if (r.supply[i] === UNVERIFIED) unverified.add(r.component[i])
      unknown += mw
      zone.unknown += mw
    } else {
      minV = Math.min(v, minV)
      maxV = Math.max(v, maxV)
      zone.min = Math.min(v, zone.min ?? v)
      zone.max = Math.max(v, zone.max ?? v)
      const excess = Math.max(lim.vmin - v, v - lim.vmax)
      if (excess > 0) {
        voltageCount++
        voltageExcess = Math.max(excess, voltageExcess)
        const mark = badVoltage.get(b.zone)
        if (!mark || mark.excess < excess)
          badVoltage.set(b.zone, { id: b.id, count: (mark?.count || 0) + 1, excess, value: v })
        else mark.count++
      }
    }
  }
  for (const [zone, m] of Object.entries(zones)) {
    if (m.unserved > 0)
      warn('loss:' + zone, 'critical', zone, g.name(zone) + ' · 失供 ' + m.unserved.toFixed(1) + ' MW')
    if (m.unknown > 0 && r.valid) warn('island:' + zone, 'warning', zone, g.name(zone) + ' · 孤岛运行未验证')
  }
  for (const [zone, w] of badVoltage) {
    warn(
      'voltage:' + zone,
      w.value < lim.emergencyMin || w.value > lim.emergencyMax ? 'critical' : 'warning',
      zone,
      g.name(zone) +
        ' · ' +
        w.count +
        ' 处电压越限' +
        (s.missing[w.id] ? '' : ' / ' + w.value.toFixed(3) + ' pu')
    )
  }
  for (let k = 0; k < g.edges.length; k++) {
    const v = r.loading[k],
      e = g.edges[k]
    if (v > peak) {
      peak = v
      peakId = e.id
    }
    if (v > lim.thermal) {
      hot++
      heatExcess = Math.max(v - lim.thermal, heatExcess)
      warn(
        'heat:' + e.id,
        v >= lim.emergency ? 'critical' : 'warning',
        e.id,
        e.name + ' · 过载 ' + v.toFixed(1) + '%'
      )
    }
  }
  for (const id in s.unavailable)
    if (s.unavailable[id]) warn('trip:' + id, 'critical', id, g.name(id) + ' · 保护退出')
  for (const id in s.missing)
    if (s.missing[id]) warn('quality:' + id, 'warning', id, g.name(id) + ' · 量测缺失')
  const ref = g.model.boundary
  let exchangeExceeded = false
  if (!r.valid) warn('solver', 'critical', 'SYSTEM', r.error + ' · 电气结果未知')
  if (r.external !== null && (r.external > ref.max || r.external < ref.min)) {
    exchangeExceeded = true
    warn('exchange', 'critical', ref.bus, '外部交换有功越限 · ' + r.external.toFixed(1) + ' MW')
  }
  if (r.externalQ !== null && (r.externalQ > ref.qmax || r.externalQ < ref.qmin)) {
    exchangeExceeded = true
    warn('qexchange', 'critical', ref.bus, '外部无功越限 · ' + r.externalQ.toFixed(1) + ' Mvar')
  }
  if (r.balance !== null && Math.abs(r.balance) > lim.balanceTolerance)
    warn('balance', 'critical', ref.bus, '功率平衡残差超限')
  let generation = 0,
    reserve = 0,
    down = 0
  const units = g.model.generators.map((u) => {
    const d = s.units[u.id],
      supplied = r.supply[g.busIndex.get(u.bus)!] === SUPPLIED
    const connected = supplied && d.online
    if (connected) {
      generation += d.p
      if (!interlocked(g, s, u.id)) {
        reserve += Math.max(0, d.cap - d.p)
        down += Math.max(0, d.p - u.min)
      }
    }
    if (d.online && d.cap < u.max - 0.001)
      warn('derate:' + u.id, 'warning', u.id, u.name + ' · 可用上限 ' + d.cap.toFixed(1) + ' MW')
    return {
      ...u,
      ...d,
      p: !d.online ? 0 : !supplied || !r.valid ? null : d.p,
      q: number(r.qGen[u.id]),
      connected,
      lock: interlocked(g, s, u.id),
    }
  })
  const reserveLow = r.valid && reserve < lim.reserve
  if (reserveLow) warn('reserve', 'warning', 'AGC', '上调备用不足 · ' + reserve.toFixed(1) + ' MW')
  const dc = g.model.dc.map((d) => ({
    ...d,
    ...s.dc[d.id],
    p: r.valid ? r.dc[d.id] : null,
    lock: interlocked(g, s, d.id),
  }))
  const sections = g.model.sections.map((sec) => {
    let flow: number | null = 0
    for (const t of sec.terms) {
      const index = g.edgeIndex.get(t.edge)
      const v = index === undefined ? r.dc[t.edge] : r.mask[index] === 3 ? r.p[index] : 0
      if (!Number.isFinite(v) || !r.valid) {
        flow = null
        break
      }
      flow += t.sign * v
    }
    if (flow !== null && Math.abs(flow) > sec.limit) {
      exchangeExceeded = true
      warn('section:' + sec.id, 'warning', sec.id, sec.name + ' · 超限 ' + Math.abs(flow).toFixed(1) + ' MW')
    }
    return { ...sec, flow }
  })
  const valid = r.valid && Math.abs(r.balance ?? Infinity) <= lim.balanceTolerance
  const summary = {
    demand,
    unserved,
    important,
    unknown,
    peak: valid ? peak : null,
    peakId,
    minV: number(minV),
    maxV: valid ? maxV : null,
    generation: valid ? generation : null,
    external: r.external,
    externalQ: r.externalQ,
    losses: r.losses,
    balance: r.balance,
    voltageCount,
    voltageExcess,
    heatExcess,
    hot,
    exchangeExceeded,
    reserveLow,
    reserve: valid ? reserve : null,
    down: valid ? down : null,
    islands: islands.size,
    unverified: unverified.size,
    valid,
    elapsed: r.elapsed,
    error: r.error,
    iterations: r.iterations,
    residual: r.residual,
  }
  return { network: page(g, s, r, g.main), units, dc, sections, zones, warnings, summary }
}
