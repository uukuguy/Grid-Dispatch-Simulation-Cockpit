import { z } from 'zod'
import settings from '../data/swing.json'
import { draw, type Group } from './model'
import { SUPPLIED, scaleAt } from './power'
import type { Episode } from './episode'
import { simulateSwing, type SwingNetwork, type SwingTrace } from './swing'
import { swingGraph } from './swingGraph'
import { attachFeeder, equippedGrid, feederGrid, partition } from './oscGrid'

// Only the requested measurements leave the worker. The chosen bus, random
// draw, other tones and submission stay private until a single answer is sealed.
const asset = z.string().min(1).max(64)
export const HuntStart = z
  .object({
    version: z.number().int().nonnegative(),
    scope: asset,
    level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  })
  .strict()
const key = z.string().uuid()
export const HuntView = z.object({ key, view: asset }).strict()
export const HuntAnswer = z.object({ key, bus: asset }).strict()
type Options = z.infer<typeof HuntStart>
type Row = (number | null)[]
type Path = { area: string; zone: string; feeder: string; bus: string }
export type Verdict = {
  chosen: string
  correct: boolean
  areaMatch: boolean
  zoneMatch: boolean
  feederMatch: boolean
  path: Path
  title: string
  sources: { path: Path; hz: number; amplitude: number }[]
  visits: number
}
type KeyMap = Map<string, Row>
function accumulate(table: KeyMap, key: string, row: Row) {
  const old = table.get(key)
  if (!old) {
    table.set(key, row.slice())
    return
  }
  for (let j = 0; j < old.length; j++) {
    const a = old[j],
      b = row[j]
    old[j] = a == null || b == null ? null : a + b
  }
}
export function candidateGroups(ep: Episode, opts: Options) {
  const { scope, version } = opts
  if (
    ep.exam ||
    ep.scenario.latency ||
    !ep.canPause ||
    ep.s.phase === 'running' ||
    ep.s.phase === 'exception'
  )
    throw Error('仅适用于已暂停且量测完整的练习')
  if (ep.s.v !== version && !ep.end) throw Error('工况已变，请更新振荡快照')
  const f = ep.getFrame(version),
    o = ep.observe(version)
  if (!f.m.summary.valid || f.m.summary.unverified || Object.values(f.s.physical.missing).some(Boolean))
    throw Error('供电或量测未核实，无法启动辨源')
  const areas = partition(o, scope)
  const r = ep.computed(f)
  const available = new Map<string, number[]>()
  for (const g of ep.grid.groups.values()) {
    if (!g.zone) continue
    const root = ep.grid.bus(g.zone)
    if (
      o.areas.length &&
      !areas.some((id) => o.areas.find((region) => region.id === id)?.name === root.region)
    )
      continue
    const members = g.buses.filter((i) => r.supply[i] === SUPPLIED && ep.grid.buses[i].demand > 0)
    if (members.length) available.set(g.id, members)
  }
  if (available.size < 2) throw Error('需要至少两条有供电的负荷馈线')
  return available
}
export type Readout = {
  kind: 'national' | 'province' | 'station' | 'feeder'
  net: SwingNetwork
  trace: SwingTrace
  // Inertia-weighted mean, never the hidden source signal.
  reference: Row
  next: (string | null)[]
  counts: number[]
  pattern: string
  block: number
  parent: string | null
}
export class Investigation {
  readonly key = crypto.randomUUID()
  private groups: Map<string, number[]>
  private tones: { path: Path; hz: number; amplitude: number }[] = []
  private freqs: KeyMap = new Map()
  private power: KeyMap = new Map()
  private reference: Row = []
  private core: ReturnType<typeof equippedGrid>
  private visited = new Set<string>()
  private sealed?: Verdict
  private duration = 0
  private hz = 0
  private count = 0
  readonly episode: string
  constructor(
    ep: Episode,
    readonly opts: Options,
    seed = crypto.getRandomValues(new Uint32Array(1))[0]
  ) {
    this.episode = ep.id
    this.groups = candidateGroups(ep, opts)
    this.core = equippedGrid(ep.observe(opts.version), opts.scope)
    const config = settings.hunt
    const random = { state: seed }
    const pick = <T>(values: T[]) => values[Math.floor(draw(random) * values.length)]
    const buses = Array.from(this.groups.values()).flat()
    this.count = buses.length
    const target = pick(buses)
    const feeder = ep.grid.groups.get(ep.grid.buses[target].group)!
    const pool = [target]
    if (opts.level >= 2) {
      const others = buses.filter((i) => ep.grid.buses[i].zone !== feeder.zone)
      pool.push(pick(others.length ? others : buses.filter((i) => ep.grid.buses[i].group !== feeder.id)))
    }
    if (opts.level >= 3) {
      const local = this.groups.get(feeder.id)!.filter((i) => !pool.includes(i))
      pool.push(pick(local.length ? local : buses.filter((i) => !pool.includes(i))))
    }
    const bands = config.bands.slice()
    for (const [j, index] of pool.entries()) {
      const bus = ep.grid.buses[index]
      const ratio = [config.targetShare, config.secondaryShare, config.localShare][j]
      const amplitude = bus.demand * scaleAt(ep.getFrame(opts.version).s.physical, bus.region) * ratio
      const tone = {
        path: this.path(ep, bus.id),
        hz: bands.splice(Math.floor(draw(random) * bands.length), 1)[0],
        amplitude,
      }
      this.tones.push(tone)
      this.simulate(ep, tone)
    }
    const rotors = this.core.grid.nodes.filter((n) => n.mass > 0)
    const mass = rotors.reduce((s, n) => s + n.mass, 0)
    this.reference = Array.from(
      { length: this.duration },
      (_, i) => rotors.reduce((s, n) => s + n.mass * this.freqs.get(n.id)![i]!, 0) / mass
    )
  }
  private path(ep: Episode, id: string): Path {
    const b = ep.grid.bus(id)
    return {
      area: ep.grid.model.areas.find((a) => a.name === b.region)?.id ?? ep.grid.profile.id,
      zone: b.zone,
      feeder: b.group,
      bus: id,
    }
  }
  private simulate(ep: Episode, tone: { path: Path; hz: number; amplitude: number }) {
    const { version } = this.opts
    const feeder = ep.grid.groups.get(tone.path.feeder)!
    const net = attachFeeder(this.core.grid, feederGrid(ep, feeder, version))
    const result = simulateSwing(net, {
      source: tone.path.bus,
      frequency: tone.hz,
      amplitude: tone.amplitude,
      type: 'continuous',
      damping: 'normal',
      atBus: true,
    })
    const core = this.core.grid.nodes.length
    this.hz = result.hz
    this.duration = result.length
    net.nodes.forEach((n, i) => {
      // Store only offsets relative to the inlet in this feeder. A second
      // disturbance elsewhere contributes the common upstream response.
      const row = result.frequency[i]
      const origin = result.frequency[net.nodes.findIndex((p) => p.id === feeder.zone)]
      accumulate(
        this.freqs,
        n.id,
        i < core ? row : row.map((v, t) => (v === null || origin[t] === null ? null : v - origin[t]!))
      )
    })
    net.edges.forEach((e, j) => accumulate(this.power, e.id, result.flow[j]))
  }
  private areaOf(ep: Episode, id: string) {
    return ep.grid.model.areas.find((a) => a.name === ep.grid.bus(id).region)?.id ?? ep.grid.profile.id
  }
  private station(ep: Episode, zone: string, groups: Group[]) {
    const { grid, fleets } = this.core
    const root = grid.nodes.find((n) => n.id === zone)!
    const net: SwingNetwork = {
      scope: zone,
      name: root.name,
      version: this.opts.version,
      nodes: [root],
      edges: [],
    }
    const fleet = fleets.find((f) => f.station === zone)
    for (const [j, id] of (fleet?.units ?? []).entries()) {
      const n = grid.nodes.find((a) => a.id === id)!
      net.nodes.push({ ...n, name: String(j + 1).padStart(2, '0') + ' 机群' })
      const edge = grid.edges.find((e) => e.id === fleet!.links[j])!
      net.edges.push({ ...edge, a: 0, b: net.nodes.length - 1 })
    }
    for (const group of groups) {
      const bus = ep.grid.buses[group.buses[0]]
      const name = group.id.slice(group.id.lastIndexOf('D') + 1) + ' 线'
      const active = this.groups.has(group.id)
      net.nodes.push({ id: bus.id, name, mass: 0, role: '馈线入口', available: active })
      const transformer = ep.grid.edges[group.edges.at(-1)!]
      net.edges.push({
        id: transformer.id,
        name: transformer.name,
        a: 0,
        b: net.nodes.length - 1,
        k: 0,
        state: active ? 'on' : 'dark',
      })
    }
    return net
  }
  read(ep: Episode, view: string): Readout {
    const { scope, version } = this.opts
    const o = ep.observe(version),
      areas = partition(o, scope)
    let net: SwingNetwork,
      kind: Readout['kind'],
      pattern = '',
      parent: string | null = null
    let next: (string | null)[] = [],
      counts: number[] = []
    if (view === 'national' && scope === 'national') {
      kind = 'national'
      net = swingGraph(o, view)
      next = net.nodes.map((n) => 'A' + n.id.slice(1))
      counts = next.map((a) =>
        Array.from(this.groups).reduce(
          (s, [id, list]) => s + (this.areaOf(ep, ep.grid.groups.get(id)!.zone) === a ? list.length : 0),
          0
        )
      )
    } else if (areas.includes(view)) {
      kind = 'province'
      net = swingGraph(o, view)
      if (scope === 'national') parent = 'national'
      counts = net.nodes.map((n) =>
        Array.from(this.groups).reduce(
          (s, [id, list]) => s + (ep.grid.groups.get(id)?.zone === n.id ? list.length : 0),
          0
        )
      )
      next = net.nodes.map((n, i) =>
        counts[i] || this.core.fleets.some((f) => f.station === n.id) ? n.id : null
      )
    } else if (this.groups.has(view)) {
      const g = ep.grid.groups.get(view)!
      kind = 'feeder'
      net = feederGrid(ep, g, version)
      parent = g.zone
      pattern = g.pattern
      this.visited.add(g.id)
      counts = net.nodes.map(
        (n, i) => +(i > 0 && this.groups.get(view)!.includes(ep.grid.busIndex.get(n.id)!))
      )
    } else {
      const g = Array.from(ep.grid.groups.values()).filter((g) => g.zone === view)
      if (!g.length || !areas.includes(this.areaOf(ep, view))) throw Error('观测区内无该站')
      net = this.station(ep, view, g)
      kind = 'station'
      parent = this.areaOf(ep, view)
      next = net.nodes.map((n) => (n.role === '馈线入口' && n.available ? ep.grid.bus(n.id).group : null))
      counts = next.map((k) => (k ? (this.groups.get(k)?.length ?? 0) : 0))
    }
    const blank = (v: null | number): Row => Array(this.duration).fill(v)
    const frequency = net.nodes.map((n) => {
      if (!n.available) return blank(null)
      const row = this.freqs.get(n.id)
      const b = ep.grid.bus(n.id)
      if (!b || b.group === 'core') return row!
      const base = this.freqs.get(b.zone)!
      return !row ? base : row.map((x, t) => (x === null || base[t] === null ? null : x + base[t]!))
    })
    const flow = net.edges.map((e) => this.power.get(e.id) ?? blank(e.state === 'on' ? 0 : null))
    return {
      kind,
      net,
      trace: { origin: 'teaching', frequency, flow, length: this.duration, hz: this.hz },
      reference: this.reference,
      next,
      counts,
      pattern,
      block: ep.grid.profile.block,
      parent,
    }
  }
  open(ep: Episode) {
    return {
      key: this.key,
      scope: this.opts.scope,
      count: this.count,
      groups: this.groups.size,
      fleets: this.core.fleets.reduce((n, f) => n + f.units.length, 0),
      level: this.opts.level,
      band: this.tones[0].hz,
      view: this.read(ep, this.opts.scope),
    }
  }
  answer(ep: Episode, bus: string) {
    if (this.sealed) {
      if (this.sealed.chosen === bus) return this.sealed
      throw Error('已经锁定本局判断')
    }
    const g = ep.grid.bus(bus)?.group
    if (!this.visited.has(g) || !this.groups.get(g)?.includes(ep.grid.busIndex.get(bus)!))
      throw Error('请先核查对应馈线，选择带电负荷母线')
    const guess = this.path(ep, bus),
      path = this.tones[0].path
    this.sealed = {
      chosen: bus,
      correct: path.bus === bus,
      areaMatch: guess.area === path.area,
      zoneMatch: guess.zone === path.zone,
      feederMatch: guess.feeder === path.feeder,
      path,
      title: ep.grid.name(path.bus),
      sources: this.tones,
      visits: this.visited.size,
    }
    return this.sealed
  }
}
export type Round = ReturnType<Investigation['open']>
