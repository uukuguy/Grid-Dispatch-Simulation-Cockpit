import type { Episode } from './episode'
import type { Grid } from './model'

// A static, public connectivity index. The tuple order is part of atlas-v1.
// Only the integer endpoints and group references use indices. Operations always use asset IDs.
export type Atlas = {
  format: 1
  model: string
  buses: [id: string, name: string, kv: number, group: number, baseDemandMW: number, critical: boolean][]
  links: [
    id: string,
    name: string,
    a: number,
    b: number,
    kind: 'line' | 'transformer' | 'coupler' | 'dc',
    group: number,
  ][]
  groups: [id: string, zone: number, pattern: string, members: number[]][]
  block: number
  territory: string
}
export function topology(grid: Grid): Atlas {
  const index = new Map([...grid.groups.keys()].map((id, i) => [id, i]))
  const groups: Atlas['groups'] = []
  for (const group of grid.groups.values())
    groups.push([group.id, grid.busIndex.get(group.zone) ?? -1, group.pattern, group.buses])
  const links: Atlas['links'] = grid.edges.map((e) => [e.id, e.name, e.a, e.b, e.kind, index.get(e.group)!])
  for (const d of grid.model.dc)
    links.push([d.id, d.name, grid.busIndex.get(d.from)!, grid.busIndex.get(d.to)!, 'dc', 0])
  return {
    format: 1,
    model: grid.model.version,
    block: grid.profile.block,
    territory: grid.profile.short,
    buses: grid.buses.map((b) => [b.id, b.name, b.kv, index.get(b.group)!, b.demand, b.critical]),
    links,
    groups,
  }
}
export const HEADER = 8,
  STRIDE = 3
export const ATLAS_MAGIC = 0x544701
// Single-use transfer buffer, little-endian float32, strictly for drawing. No kernel arrays are transferred.
export function atlasState(ep: Episode, v: number): ArrayBuffer {
  const frame = ep.visibleFrame(v),
    { grid } = ep,
    { s, m } = frame
  const n = grid.buses.length,
    b = grid.edges.length + grid.model.dc.length
  const data = new Float32Array(HEADER + STRIDE * (n + b))
  data.set([ATLAS_MAGIC, v, s.v, s.t, n, b, s.physical.factor, Number(m.summary.valid)])
  const result = ep.computed(frame)
  let k = HEADER
  for (let i = 0; i < n; i++) {
    const gap = s.physical.missing[grid.buses[i].id]
    data[k++] = gap || !m.summary.valid ? NaN : result.vm[i]
    data[k++] = gap || !m.summary.valid ? NaN : result.angle[i]
    data[k++] = result.supply[i] | (gap ? 4 : 0)
  }
  for (let i = 0; i < grid.edges.length; i++) {
    data[k++] = m.summary.valid ? result.p[i] : NaN
    data[k++] = m.summary.valid ? result.loading[i] : NaN
    data[k++] = result.mask[i] | (s.physical.unavailable[grid.edges[i].id] ? 4 : 0)
  }
  for (const d of m.dc) {
    const x = d.p ?? NaN
    data[k++] = m.summary.valid ? x : NaN
    data[k++] = m.summary.valid ? (Math.abs(x) * 100) / d.limit : NaN
    data[k++] = d.online ? 3 : 4
  }
  return data.buffer
}
export function openAtlas(input: ArrayBuffer, graph: Atlas, version: number, meterVersion: number) {
  const field = new Float32Array(input)
  if (
    field[0] !== ATLAS_MAGIC ||
    field[1] !== version ||
    field[2] !== meterVersion ||
    graph.buses.length !== field[4] ||
    graph.links.length !== field[5] ||
    field.length !== HEADER + STRIDE * (field[4] + field[5])
  )
    throw Error('全网观测版本或设备数量不一致')
  return field
}
