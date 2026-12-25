import { z } from 'zod'
import provincial from '../data/provincial.json'
import provinces from '../data/areas.json'
import core from '../data/core.json'
import profiles from '../data/portfolio.json'
import snapshots from '../data/snapshots.json'

export const portfolio = profiles
export const initialStates = snapshots
export type Profile = (typeof profiles)[number]
const id = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9_.-]{0,45}$/)
  .refine((x) => !(x in Object.prototype))
const positive = z.number().positive()
const vm = z.number().min(0.8).max(1.2)
const named = { id, name: z.string().min(1).max(60) }
const branch = { ...named, from: id, to: id }
const range = { min: z.number(), max: z.number(), qmin: z.number(), qmax: z.number() }
export type Area = (typeof provinces)[number]
const dispatch = { id, bus: id, vm, ...range }
export const ModelSchema = z.object({
  areas: z
    .array(
      z.object({
        ...named,
        scale: positive,
        bias: positive,
        pattern: z.string(),
        type: z.string(),
        x: z.number(),
        y: z.number(),
      })
    )
    .default([]),
  dc: z
    .array(
      z.object({
        ...branch,
        kv: positive,
        limit: positive,
        target: z.number().nonnegative(),
        loss: z.number().min(0).max(0.2),
        ramp: positive,
        delay: z.number().int().positive(),
      })
    )
    .default([]),
  sections: z
    .array(
      z.object({
        ...named,
        limit: positive,
        terms: z.array(z.object({ edge: id, sign: z.union([z.literal(-1), z.literal(1)]) })).min(1),
      })
    )
    .default([]),
  version: z.string().min(1),
  baseMva: positive,
  timezone: z.string(),
  source: z.string().min(1),
  boundary: z.object(dispatch),
  buses: z
    .array(
      z.object({
        ...named,
        region: z.string(),
        kv: positive,
        demand: z.number().nonnegative(),
        qRatio: z.number().optional(),
        critical: z.boolean(),
      })
    )
    .min(2),
  lineParameters: z.object({ r: positive, x: positive, c: z.number().nonnegative() }),
  lines: z
    .array(
      z.object({
        ...branch,
        km: positive,
        ka: positive,
        r: positive.optional(),
        x: positive.optional(),
        c: z.number().nonnegative().optional(),
      })
    )
    .min(1),
  transformers: z.array(z.object({ ...branch, mva: positive, r: z.number().nonnegative(), x: positive })),
  couplers: z.array(z.object(branch)),
  generators: z
    .array(
      z.object({
        ...named,
        ...dispatch,
        type: z.string(),
        ramp: positive,
        delay: z.number().int().positive(),
        weight: z.number().nonnegative(),
      })
    )
    .min(1),
})
export const SnapshotSchema = z.object({
  ...named,
  version: z.string().min(1),
  timestamp: z.iso.datetime({ offset: true }),
  factor: positive,
  output: z.record(id, z.number()),
  opened: z.array(z.string()),
  tagged: z.array(z.string()),
  local: z.array(z.string()),
})
export type Model = z.infer<typeof ModelSchema>
export type Initial = z.infer<typeof SnapshotSchema>
export type Generator = Model['generators'][number]
export type Bus = Model['buses'][number] & { zone: string; group: string }
export type Branch = {
  id: string
  name: string
  from: string
  to: string
  kind: 'line' | 'transformer' | 'coupler'
  a: number
  b: number
  group: string
  r: number
  x: number
  charging: number
  rate: number
  km: number
}
export const ends = (e: Branch) =>
  e.kind === 'coupler' ? [e.id] : e.kind === 'line' ? [e.id + ':F', e.id + ':T'] : []
export function checkModel(model: Model, initial: Initial) {
  const bus = new Map(model.buses.map((b) => [b.id, b]))
  const all = new Set<string>(),
    controls = new Set<string>()
  for (const a of [
    ...model.buses,
    ...model.lines,
    ...model.transformers,
    ...model.couplers,
    ...model.dc,
    ...model.generators,
    model.boundary,
  ]) {
    if (all.has(a.id)) throw Error('重复设备标识 ' + a.id)
    all.add(a.id)
    if ('from' in a) {
      if (!bus.has(a.from) || !bus.has(a.to) || a.from === a.to) throw Error('连接关系无效 ' + a.id)
      if (!('mva' in a) && bus.get(a.from)!.kv !== bus.get(a.to)!.kv) throw Error('电压等级不匹配 ' + a.id)
      if ('km' in a) {
        controls.add(a.id + ':F')
        controls.add(a.id + ':T')
      } else if (!('mva' in a) && !('loss' in a)) controls.add(a.id)
    }
    if ('bus' in a && (!bus.has(a.bus) || a.max <= a.min || a.qmax <= a.qmin))
      throw Error('电源参数或母线无效 ' + a.id)
  }
  for (const key of Object.keys(initial.output))
    if (!model.generators.some((g) => g.id === key)) throw Error('未知初始机组 ' + key)
  const sections = new Set<string>()
  const observable = new Set([...model.lines, ...model.transformers, ...model.dc].map((a) => a.id))
  for (const dc of model.dc) if (dc.target > dc.limit) throw Error('直流计划超限 ' + dc.id)
  for (const sec of model.sections) {
    if (
      sections.has(sec.id) ||
      all.has(sec.id) ||
      new Set(sec.terms.map((t) => t.edge)).size !== sec.terms.length
    )
      throw Error('断面标识或组成重复 ' + sec.id)
    sections.add(sec.id)
    for (const t of sec.terms) if (!observable.has(t.edge)) throw Error('断面映射缺失 ' + t.edge)
  }
  const buses = new Set([model.boundary.bus])
  for (const g of model.generators) {
    if (buses.has(g.bus)) throw Error('同母线存在多个调压源，须先等值 ' + g.id)
    buses.add(g.bus)
    const p = initial.output[g.id]
    if (p === undefined || p < g.min || p > g.max) throw Error('初始出力缺失或越界 ' + g.id)
  }
  for (const key of initial.opened) if (!controls.has(key)) throw Error('未知开关 ' + key)
  for (const key of [...initial.tagged, ...initial.local])
    if (!controls.has(key) && !all.has(key)) throw Error('挂牌或远方状态映射失败 ' + key)
}
// Versioned, serializable generator. The generated model never depends on the runtime clock.
export function draw(stream: { state: number }) {
  stream.state = (Math.imul(1664525, stream.state) + 1013904223) >>> 0
  return stream.state / 4294967296
}
// The independent provincial cases and the eight-area exercise share device
// identities and wiring. The operating area uses its own voltage and power base,
// transfer limits and dispatch. It is a separate snapshot, not a saved local episode.
const regions: Record<string, (typeof provincial)[keyof typeof provincial]> = provincial
const dispatchBase = [544, 718, 695, 580, 620, 575, 699, 647]
function provinceModel(name: string, length: number) {
  const local = regions[name]
  const m = ModelSchema.parse(
    local
      ? {
          ...core,
          ...local,
          version: 'SYN-' + provinces.find((a) => a.name === name)!.id + '-2.0',
          boundary: { ...core.boundary, min: -250, max: 280, qmin: -320, qmax: 320 },
        }
      : core
  )
  if (!local) {
    for (const l of m.lines) l.km *= length
    m.sections = [
      {
        id: 'CENTRE',
        name: '中枢受入断面',
        limit: 320,
        terms: ['L24', 'L34', 'L65'].map((edge) => ({ edge, sign: 1 as const })),
      },
    ]
  }
  return m
}
export function modelFor(p: Profile): Model {
  const m = provinceModel(p.short, p.length)
  if (p.pattern === 'national') {
    // Eight fictional areas, with different load mixes and dispatchable capacities.
    const large: Model = {
      ...m,
      buses: [],
      lines: [],
      generators: [],
      couplers: [],
      transformers: [],
      areas: provinces,
      version: 'CN-SYN-NATIONAL-2.0',
      sections: [],
      boundary: { ...m.boundary, bus: 'U6', min: -1900, max: 2450, qmin: -2200, qmax: 2200 },
    }
    const ties = [
      [6, 2],
      [2, 7],
      [7, 3],
      [3, 0],
      [0, 5],
      [5, 1],
      [1, 6],
      [1, 4],
      [4, 0],
      [2, 4],
      [4, 7],
      [4, 5],
    ]
    for (const [i, a] of provinces.entries()) {
      const network = provinceModel(a.name, p.length)
      const pre = i ? a.id + '-' : '',
        key = (k: string) => pre + k,
        title = (device: { id: string; name: string }) => (i ? a.name + ' · ' : '') + device.name
      const s = a.scale,
        kv = 500 / 220
      large.buses.push({
        id: 'U' + i,
        name: a.name + '换流枢纽',
        region: a.name,
        kv: 1000,
        demand: 0,
        critical: false,
      })
      for (const b of network.buses)
        large.buses.push({
          ...b,
          id: key(b.id),
          name: title(b),
          kv: b.kv === 110 ? 220 : 500,
          demand: b.demand * s * a.bias,
          region: a.name,
        })
      for (const l of network.lines) {
        const ratio = network.buses.find((b) => b.id === l.from)!.kv === 110 ? 2 : kv
        large.lines.push({
          ...l,
          id: key(l.id),
          name: title(l),
          from: key(l.from),
          to: key(l.to),
          // Keep per-unit series drop under the voltage and dispatch scaling.
          km: (l.km * ratio ** 2) / s,
          ka: (l.ka * s) / ratio,
          c: ((l.c ?? m.lineParameters.c) * s * s) / ratio ** 4,
        })
      }
      for (const t of network.transformers)
        large.transformers.push({
          ...t,
          id: key(t.id),
          name: title(t),
          from: key(t.from),
          to: key(t.to),
          mva: t.mva * s * (i === 0 ? 1.4 : 1),
        })
      for (const c of network.couplers)
        large.couplers.push({ ...c, id: key(c.id), name: title(c), from: key(c.from), to: key(c.to) })
      for (const g of network.generators)
        large.generators.push({
          ...g,
          id: key(g.id),
          name: title(g),
          bus: key(g.bus),
          // The coastal generator regulates the receiving end of a longer corridor.
          vm: !i && g.id === 'G3' ? 1.025 : g.vm,
          min: g.min * s,
          max: g.max * s,
          qmin: g.qmin * s,
          qmax: g.qmax * s,
          ramp: g.ramp * s,
          weight: i ? 0 : g.weight,
        })
      if (i)
        for (const section of network.sections)
          large.sections.push({
            ...section,
            id: key(section.id),
            name: a.name + ' · ' + section.name,
            limit: section.limit * s,
            terms: section.terms.map((term) => ({ ...term, edge: key(term.edge) })),
          })
      large.transformers.push({
        id: 'TU' + i,
        name: a.name + '省间主变',
        from: 'U' + i,
        to: key('B9'),
        mva: 3200,
        r: 0.002,
        x: 0.1,
      })
    }
    for (const [a, b] of ties)
      large.lines.push({
        id: 'X' + a + b,
        name: provinces[a].name + provinces[b].name + '交流线',
        from: 'U' + a,
        to: 'U' + b,
        km: 130 + ((a + b) % 3) * 50,
        ka: 1.5,
        c: 2.244, // Net charging after 78% equivalent shunt compensation on the synthetic UHV corridor.
      })
    large.dc = [
      {
        id: 'D10',
        name: '岚港直流',
        from: 'U1',
        to: 'U0',
        kv: 800,
        target: 480,
        limit: 1000,
        ramp: 25,
        loss: 0.024,
        delay: 3,
      },
      {
        id: 'D23',
        name: '朔星直流',
        from: 'U2',
        to: 'U3',
        kv: 800,
        target: 435,
        limit: 900,
        ramp: 20,
        loss: 0.021,
        delay: 3,
      },
    ]
    large.sections = [
      {
        id: 'WEST',
        name: '西电东送断面',
        limit: 1450,
        terms: ['X40', 'X73', 'D10', 'D23'].map((edge) => ({ edge, sign: 1 as const })),
      },
      {
        id: 'EAST',
        name: '云港交流受入断面',
        limit: 340,
        terms: [
          { edge: 'X30', sign: 1 },
          { edge: 'X40', sign: 1 },
          { edge: 'X05', sign: -1 },
        ],
      },
      ...large.sections,
    ]
    return large
  }
  return m
}
export interface Group {
  id: string
  zone: string
  buses: number[]
  edges: number[]
  pattern: string
}
// Geometry is deliberately absent. The same electrical indices are used by both views.
export class Grid {
  buses: Bus[] = []
  edges: Branch[] = []
  busIndex = new Map<string, number>()
  edgeIndex = new Map<string, number>()
  groups = new Map<string, Group>()
  main: Group = { id: 'core', zone: '', buses: [], edges: [], pattern: 'core' }
  constructor(
    readonly profile: Profile,
    readonly model: Model,
    readonly initial: Initial
  ) {
    checkModel(model, initial)
    const { baseMva: base, lineParameters: params } = model
    this.groups.set('core', this.main)
    for (const b of model.buses) this.addBus({ ...b, group: 'core', zone: b.id })
    for (const l of model.lines) {
      const zb = this.bus(l.from).kv ** 2 / base
      this.addEdge({
        ...l,
        kind: 'line',
        r: ((l.r ?? params.r) * l.km) / zb,
        x: ((l.x ?? params.x) * l.km) / zb,
        charging: 2 * Math.PI * 50 * (l.c ?? params.c) * 1e-9 * l.km * zb,
        rate: l.ka * this.bus(l.from).kv * Math.sqrt(3),
        group: 'core',
      })
    }
    for (const t of model.transformers)
      this.addEdge({
        ...t,
        kind: 'transformer',
        r: (t.r * base) / t.mva,
        x: (t.x * base) / t.mva,
        rate: t.mva,
        km: 0,
        charging: 0,
        group: 'core',
      })
    for (const c of model.couplers)
      this.addEdge({ ...c, kind: 'coupler', r: 0, x: 0, rate: 0, km: 0, charging: 0, group: 'core' })
    if (profile.buses > model.buses.length) this.expand()
  }
  get switches() {
    return this.edges.reduce((n, e) => n + (e.kind === 'line' ? 2 : e.kind === 'coupler' ? 1 : 0), 0)
  }
  bus(id: string) {
    return this.buses[this.busIndex.get(id)!]
  }
  edge(id: string) {
    return this.edges[this.edgeIndex.get(id)!]
  }
  name(id: string) {
    const [key, end] = id.split(':')
    const e = this.edge(key)
    if (e) return e.name + (end === 'F' ? ' · 首端' : end === 'T' ? ' · 末端' : '')
    return (
      this.bus(key)?.name ??
      this.model.generators.find((g) => g.id === key)?.name ??
      this.model.dc.find((d) => d.id === key)?.name ??
      id
    )
  }
  private addBus(b: Bus) {
    if (this.busIndex.has(b.id) || this.edgeIndex.has(b.id)) throw Error('重复母线 ' + b.id)
    this.busIndex.set(b.id, this.buses.length)
    this.groups.get(b.group)!.buses.push(this.buses.length)
    this.buses.push(b)
  }
  private addEdge(e: Omit<Branch, 'a' | 'b'>) {
    if (this.edgeIndex.has(e.id) || this.busIndex.has(e.id)) throw Error('重复支路 ' + e.id)
    this.edgeIndex.set(e.id, this.edges.length)
    this.groups.get(e.group)!.edges.push(this.edges.length)
    this.edges.push({ ...e, a: this.busIndex.get(e.from)!, b: this.busIndex.get(e.to)! })
  }
  private expand() {
    const { buses, seed, block, pattern, kv } = this.profile
    const rng = { state: seed },
      rnd = () => draw(rng)
    const roots = this.main.buses.filter((i) => this.buses[i].demand > 0)
    const n = roots.length
    const extra = buses - this.main.buses.length
    for (let z = 0; z < n; z++) {
      const root = this.buses[roots[z]],
        zone = root.id
      const count = Math.floor(extra / n) + (z < extra % n ? 1 : 0)
      if (!count) continue
      const shares = Array.from({ length: count }, () => 0.5 + rnd())
      const total = shares.reduce((a, b) => a + b)
      const distributed = root.demand * 0.86
      root.demand -= distributed
      const num = Math.ceil(count / block)
      for (let k = 0; k < num; k++) {
        const gid = zone + 'D' + String(k + 1).padStart(3, '0')
        const topology =
          pattern === 'national'
            ? this.model.areas.find((a) => a.name === root.region)!.pattern
            : pattern === 'mixed'
              ? ['mesh', 'ring', 'comb', 'tree'][(k + z) % 4]
              : pattern
        const group: Group = { id: gid, zone, buses: [], edges: [], pattern: topology }
        this.groups.set(gid, group)
        const width = Math.ceil(Math.sqrt(block))
        const size = Math.floor(count / num) + (k < count % num ? 1 : 0)
        const voltage =
          pattern === 'national'
            ? this.model.version === 'CN-SYN-NATIONAL-2.0' && root.kv === 500 && k % 3 === 0
              ? 220
              : 110
            : kv >= root.kv
              ? 35
              : kv
        let sum = 0
        const link = (i: number, j: number) => {
          const from = this.buses[group.buses[i]].id,
            to = this.buses[group.buses[j]].id
          const km = (0.38 + rnd() * 1.2) * (voltage / 35)
          const zb = voltage ** 2 / this.model.baseMva
          const name = gid + ' · ' + (i + 1) + '–' + (j + 1)
          this.addEdge({
            id: 'F' + gid + '.' + (i + 1) + '.' + (j + 1),
            name,
            from,
            to,
            kind: 'line',
            r: (0.095 * km) / zb,
            x: (0.315 * km) / zb,
            charging: 0,
            rate: Math.max(4, (distributed / num) * 1.8),
            km,
            group: gid,
          })
        }
        for (let j = 0; j < size; j++) {
          const demand = (shares.pop()! * distributed) / total
          sum += demand
          this.addBus({
            id: gid + '.' + (j + 1),
            name: root.name + ' ' + (k + 1) + '区 ' + (j + 1) + '号',
            kv: voltage,
            region: root.region,
            demand,
            critical: root.critical && j % 7 === 0,
            zone,
            group: gid,
          })
          if (!j) continue
          if (topology === 'mesh') {
            if (j % width !== 0) link(j - 1, j)
            if (j >= width) link(j - width, j)
          } else if (topology === 'tree') link(Math.floor((j - 1) / 2), j)
          else if (topology === 'comb') link(j % width === 0 ? j - width : j - 1, j)
          else link(j - 1, j)
        }
        if (topology === 'ring' && size > 2) link(size - 1, 0)
        const rate = Math.max(5, sum * 1.8),
          scale = this.model.baseMva / rate
        this.addEdge({
          id: 'T' + gid,
          name: root.name + ' ' + (k + 1) + '区主变',
          from: zone,
          to: gid + '.1',
          kind: 'transformer',
          r: 0.003 * scale,
          x: 0.045 * scale,
          rate,
          km: 0,
          charging: 0,
          group: gid,
        })
      }
    }
  }
}
export function demoGrid(id = 'harbor', snapshot = 'evening') {
  const p = portfolio.find((p) => p.id === id)
  if (!p) throw Error('找不到电网模型')
  const initial = SnapshotSchema.parse(initialStates.find((s) => s.id === snapshot))
  return new Grid(p, modelFor(p), expandSnapshot(p, initial))
}
function stationSnapshot(name: string, base: Initial) {
  const local = regions[name]
  if (!local) return base
  const output = (local.output as Record<string, Record<string, number>>)[base.id]
  if (!output) throw Error('缺少省网初态 ' + name)
  const id = local.lines[0].id
  return {
    ...base,
    version: 'S-2',
    output: { ...output },
    opened: [...local.opened],
    tagged: base.id === 'peak' ? [id] : [],
    local: base.id === 'night' ? [id + ':F'] : [],
  }
}
export function expandSnapshot(p: Profile, initial: Initial) {
  if (p.pattern !== 'national') return stationSnapshot(p.short, initial)
  const result: Initial = { ...initial, opened: [], tagged: [], local: [], output: {} }
  for (const [i, a] of provinces.entries()) {
    const pre = i ? a.id + '-' : ''
    const state = stationSnapshot(a.name, initial)
    result.version = 'U-2'
    const nominal = regions[a.name]?.output.evening
    const scale = nominal ? dispatchBase[i] / Object.values(nominal).reduce((a, b) => a + b, 0) : 1
    for (const k of ['opened', 'tagged', 'local'] as const) result[k].push(...state[k].map((id) => pre + id))
    for (const [key, v] of Object.entries(state.output)) {
      result.output[pre + key] = v * a.scale * scale
    }
  }
  return result
}

export function publicProfile({ id, name, short, type, buses, pattern, description }: Profile) {
  // Historical episodes retain their original electrical model and event text.
  const label = id === 'union' ? portfolio.find((p) => p.id === id)!.name : name
  return { id, name: label, short, type, buses, pattern, description }
}
