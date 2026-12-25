import settings from '../data/difficulty.json'
import { canDispatch, type Authority } from './authority'
import { draw, type Grid } from './model'
import type { Course, Disturbance } from './scenario'

export const tiers = ['guided', 'standard', 'expert'] as const
export type Tier = (typeof tiers)[number]
export const tierNames: Record<Tier, string> = { guided: '跟班', standard: '标准', expert: '极限' }

// These limits are frozen into the scenario. Only difficulty metadata may be
// shown at the start. In particular a trip site and its time remain private.
export function difficulty(course: Pick<Course, 'id' | 'level' | 'challenge'>, tier: Tier = 'standard') {
  const { guided, standard, expert, version } = settings
  const base = course.challenge
  const idx = course.level - 1
  const high = tier === 'expert',
    low = tier === 'guided'
  const orders = high
    ? base
      ? base.orders + 1
      : ((expert.overrides as Record<string, number>)[course.id] ?? expert.orders[idx])
    : base
      ? base.orders + (low ? guided.ordersExtra : 0)
      : undefined
  const riskSeconds = base
    ? high
      ? ((expert.riskSeconds as Record<string, number>)[course.id] ?? base.riskSeconds)
      : Math.round(base.riskSeconds * (low ? guided.riskScale : 1))
    : settings.dutyRiskSeconds[tier] + ((settings.dutyExtraSeconds as Record<string, number>)[course.id] ?? 0)
  const response = high ? expert.response[idx] : low ? guided.response : standard.response
  const hold = high ? expert.hold[idx] : low ? guided.hold : standard.hold
  return {
    tier,
    version,
    orders,
    riskSeconds: riskSeconds as number | undefined,
    response,
    hold,
    speed: low ? guided.speed : undefined,
  }
}
export type Difficulty = ReturnType<typeof difficulty>

export const secondBlock = 'practice-second'
export function secondaryFault(
  grid: Grid,
  desk: Authority,
  course: Course,
  events: Disturbance[],
  seed: number,
  maintenance?: string
): Disturbance[] {
  const config = settings.expert
  const lines = (config.secondaryLines as Record<string, string[]>)[
    course.model === 'county' ? 'harbor' : course.model
  ]
  const avoid = new Set(
    [
      ...grid.initial.opened,
      ...grid.initial.tagged,
      ...grid.initial.local,
      ...events.map((e) => e.target),
    ].map((id) => id.split(':')[0])
  )
  // A planned second trip must not cut off its own return path. Remove
  // concurrently outaged circuits from the AC graph before choosing a line.
  // A DC transfer does not synchronise the separated components.
  const down = new Set([
    ...grid.initial.opened.map((k) => k.split(':')[0]),
    ...events.filter((e) => e.type === 'trip' || e.type === 'open').map((e) => e.target),
    ...(maintenance ? [desk.prefix + maintenance] : []),
  ])
  const interconnected = (id: string) => {
    const edge = grid.edge(id)!
    if (down.has(id)) return false
    const map = new Map<number, number[]>()
    const add = (a: number, b: number) => {
      if (!map.has(a)) map.set(a, [])
      map.get(a)!.push(b)
    }
    for (const k of grid.main.edges) {
      const e = grid.edges[k]
      if (e.id === id || down.has(e.id)) continue
      add(e.a, e.b)
      add(e.b, e.a)
    }
    const seen = new Set([edge.a])
    for (const a of seen) for (const b of map.get(a) ?? []) seen.add(b)
    return seen.has(edge.b)
  }
  const viable = lines
    .map((line) => desk.prefix + line)
    .filter(
      (id) => grid.edge(id)?.kind === 'line' && !avoid.has(id) && canDispatch(desk, id) && interconnected(id)
    )
  if (!viable.length) throw Error('本工况无可用的附加故障通道')
  const state = { state: (seed ^ 0x13ac43) >>> 0 }
  const line = viable[Math.floor(draw(state) * viable.length)]
  const idx = course.level - 1
  const first = events.length ? Math.min(...events.map((e) => e.at)) : 30
  const at = Math.min(
    first + 45 + Math.floor(draw(state) * 21),
    course.duration - config.hold[idx] - config.tripSeconds[idx] - 30
  )
  const release = at + config.tripSeconds[idx]
  const avoidMeters = new Set(events.filter((e) => e.type === 'telemetry').map((e) => e.target))
  const edge = grid.edge(line)!
  const bus = [edge.to, edge.from].find((k) => !avoidMeters.has(k))
  if (!bus || at <= first) throw Error('本工况无法编排并发故障')
  return [
    { at, type: 'trip', target: line, block: secondBlock },
    { at, type: 'telemetry', target: bus, block: secondBlock },
    { at: release - 4, type: 'restoreTelemetry', target: bus, block: secondBlock },
    { at: release, type: 'repair', target: line, block: secondBlock },
  ]
}
