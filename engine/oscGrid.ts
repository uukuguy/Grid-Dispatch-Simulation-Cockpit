import type { Episode, Observation } from './episode'
import type { Group } from './model'
import { swingGraph } from './swingGraph'
import { nominalHz, type SwingNetwork, type SwingStation } from './swing'
import settings from '../data/swing.json'

// All real feeder identifiers below belong to the current *synthetic* grid.
// A teaching fleet splits, never duplicates, the station's inertia. It only
// exists inside an oscillation study, and adds no dispatchable generation.
export type Fleet = { station: string; units: string[]; links: string[] }
export const partition = (o: Observation, scope: string) => {
  if (o.areas.length === 0) {
    if (scope !== o.profile.id) throw Error('观测区与电网不匹配')
    return [scope]
  }
  if (scope === 'national') return o.areas.map((a) => a.id)
  if (!o.areas.some((a) => a.id === scope)) throw Error('观测区与电网不匹配')
  return [scope]
}
export function equippedGrid(o: Observation, scope: string) {
  const areas = partition(o, scope)
  const national = scope === 'national'
  const parts = [...(national ? ['national'] : []), ...areas].map((s) => swingGraph(o, s))
  const grid: SwingNetwork = { scope, name: parts[0].name, version: o.meterVersion, nodes: [], edges: [] }
  const indexes = new Map<string, number>()
  const fleets: Fleet[] = []
  for (const part of parts) {
    const offset = grid.nodes.length
    for (const node of part.nodes) {
      const n = { ...node }
      if (national && (n.role === '区域等值' || n.role === '外网等值')) {
        // The full model has one actual external equivalent. Standalone
        // provincial boundary equivalents must not be counted eight times.
        n.mass =
          n.id === o.boundary.bus && n.available
            ? (2 * settings.externalH * settings.externalMVA) / (2 * Math.PI * nominalHz)
            : 0
        n.role = n.mass ? '外网等值' : '联络站'
      }
      indexes.set(n.id, grid.nodes.length)
      grid.nodes.push(n)
    }
    for (const e of part.edges) grid.edges.push({ ...e, a: e.a + offset, b: e.b + offset })
  }
  if (national) {
    for (const t of o.network.edges.filter((e) => /^TU\d+$/.test(e.id))) {
      const a = indexes.get(t.from)!,
        b = indexes.get(t.to)!
      const on =
        !t.unavailable && t.positions.every(Boolean) && grid.nodes[a].available && grid.nodes[b].available
      grid.edges.push({
        id: t.id,
        name: t.name,
        a,
        b,
        k: on ? t.rate * 0.88 : 0,
        state: t.unavailable ? 'trip' : on ? 'on' : 'dark',
      })
    }
  }
  const bands = settings.fleet as Record<string, number[]>
  for (const u of o.units) {
    const i = indexes.get(u.bus)
    if (i === undefined || !u.connected) continue
    const n = grid.nodes[i]
    if (!n.mass) continue
    const hz = bands[u.type[0]] ?? bands['火']
    const weights = hz.map((_, k) => 1 + ((k + u.id.length) % 3) * 0.17)
    const total = weights.reduce((a, b) => a + b)
    const group: Fleet = { station: n.id, units: [], links: [] }
    for (const [j, f] of hz.entries()) {
      const m = (n.mass * weights[j]) / total
      const suffix = (j + 1).toString().padStart(2, '0')
      const child: SwingStation = {
        id: u.id + '#' + suffix,
        name: n.name + ' ' + suffix + ' 群',
        available: true,
        mass: m,
        role: '合成机群',
      }
      const id = 'S-' + child.id
      grid.edges.push({
        id,
        name: child.name + ' 接入',
        a: i,
        b: grid.nodes.length,
        k: m * (2 * Math.PI * f) ** 2,
        state: 'on',
      })
      grid.nodes.push(child)
      group.units.push(child.id)
      group.links.push(id)
    }
    n.mass = 0
    fleets.push(group)
  }
  return { grid, fleets }
}
// A radial attachment may contain rings or meshes. Linearise every
// energised internal branch using the observed AC voltage and angle.
export function feederGrid(ep: Episode, group: Group, v = ep.s.v): SwingNetwork {
  const g = ep.grid
  const f = ep.getFrame(v)
  const results = ep.computed(f)
  const data = ep.detail(group, v)
  const root = f.m.network.buses.find((b) => b.id === group.zone)!
  const buses = [root, ...data.buses]
  const map = new Map(buses.map((b, i) => [b.id, i]))
  const nodes = buses.map((b, i) => ({
    id: b.id,
    name: b.name.replace(/^[^·]+ · /, ''),
    mass: 0,
    available: b.supply === 1 && !b.missing,
    role: i === 0 ? '上级站' : '负荷母线',
  }))
  const edges = group.edges.map((index) => {
    const e = g.edges[index]
    const a = map.get(e.from)!,
      b = map.get(e.to)!
    const state = f.s.physical.unavailable[e.id]
      ? 'trip'
      : results.mask[index] !== 3
        ? 'open'
        : !nodes[a].available || !nodes[b].available
          ? 'dark'
          : 'on'
    const angle = ((buses[a].angle! - buses[b].angle!) * Math.PI) / 180
    const k = state === 'on' ? (g.model.baseMva / e.x) * buses[a].vm! * buses[b].vm! * Math.cos(angle) : 0
    return { id: e.id, name: e.name, a, b, k, state } satisfies SwingNetwork['edges'][number]
  })
  return { scope: group.id, name: nodes[0].name + ' · ' + group.id, version: v, nodes, edges }
}
// Every expanded feeder has exactly one connection to the backbone. Passive
// feeders with no excitation contribute zero incremental transfer. Omitting
// those leaves from the solve is exact for this lossless linear model.
export function attachFeeder(core: SwingNetwork, feeder: SwingNetwork): SwingNetwork {
  const root = core.nodes.findIndex((n) => n.id === feeder.nodes[0].id)
  if (root < 0) throw Error('馈线未接入当前观测区')
  const index = (i: number) => (i === 0 ? root : core.nodes.length + i - 1)
  return {
    ...core,
    nodes: [...core.nodes, ...feeder.nodes.slice(1)],
    edges: [...core.edges, ...feeder.edges.map((e) => ({ ...e, a: index(e.a), b: index(e.b) }))],
  }
}
