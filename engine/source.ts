import { directoryPage, directoryQuery, checkDirectory, demoDirectory } from './directory'
import { stationWeather } from './weather'
import { z } from 'zod'
import { demoGrid, Grid, ModelSchema, SnapshotSchema, initialStates, portfolio, type Profile } from './model'
import { initialPhysical, ACSolver } from './power'
import samples from '../data/samples.json'
import { teaching } from './scenario'

const stamp = z.iso.datetime({ offset: true })
const ref = z.string().min(1).max(120)
const scope = z.enum(['national', 'provincial', 'regional'])
const field = z.enum(['p_mw', 'q_mvar', 'vm_pu', 'closed'])
const interval = z.object({ start: stamp, end: stamp }).refine((x) => Date.parse(x.start) < Date.parse(x.end))
const model = { model_id: ref, version: ref }
const snapshot = { ...model, timestamp: stamp }
const document = z
  .object({
    document: ref,
    version: ref,
    clause: ref,
    text: z.string().min(1),
    scope: ref,
    status: z.enum(['草稿', '教学示例', '已确认', '已停用']),
    effective_from: z.iso.date(),
    effective_to: z.iso.date(),
    confirmed_by: ref.optional(),
    confirmed_at: stamp.optional(),
  })
  .refine(
    (x) =>
      x.effective_from <= x.effective_to && (x.status !== '已确认' || !!(x.confirmed_at && x.confirmed_by))
  )
export const queries = {
  query_grid_directory: directoryQuery,
  load_grid_model: z.object(model).strict(),
  load_operating_snapshot: z.object(snapshot).strict(),
  query_timeseries: z
    .object({ asset_ids: z.array(ref).min(1), time_range: interval, fields: z.array(field).min(1) })
    .strict(),
  query_fault_history: z.object({ time_range: interval, region: ref, asset_class: ref }).strict(),
  query_weather: z
    .object({
      locations: z.array(ref).min(1),
      time_range: interval,
      data_type: z.enum(['observed', 'forecast']),
      as_of: stamp,
    })
    .strict(),
  query_regulations: z.object({ scope, effective_at: stamp }).strict(),
  query_interchange_plan: z.object({ section_ids: z.array(ref).min(1), time_range: interval }).strict(),
  query_agent: z
    .object({
      topic: z.enum(['asset_mapping', 'regulations', 'source_lookup']),
      query: z.string().min(1).max(500),
    })
    .strict(),
}
export const resources = {
  query_grid_directory: directoryPage,
  load_grid_model: z.object({
    ...model,
    scope,
    network: ModelSchema,
    units: z.literal('MW/Mvar/kV/km/kA/pu'),
    injection: z.literal('generation_positive'),
    frequency_hz: z.literal(50),
    asset_map: z.array(z.object({ asset_id: ref, source_id: ref, authority: ref })).min(1),
  }),
  load_operating_snapshot: z.object({
    ...snapshot,
    initial: SnapshotSchema,
    topology: z.enum(['exact', 'approximate']),
    base_mva: z.number().positive(),
  }),
  query_timeseries: z.array(
    z
      .object({
        asset_id: ref,
        field,
        timestamp: stamp,
        received_at: stamp,
        value: z.number().nullable(),
        quality: z.enum(['valid', 'missing', 'suspect']),
      })
      .refine(
        (x) =>
          Date.parse(x.received_at) >= Date.parse(x.timestamp) &&
          (x.quality === 'missing') === (x.value === null)
      )
  ),
  query_fault_history: z.array(
    z.object({
      asset_id: ref,
      occurred_at: stamp,
      block_id: ref,
      action: ref,
      cause: ref,
      released_at: stamp.nullable(),
    })
  ),
  query_weather: z.array(
    z.object({
      location: ref,
      type: z.enum(['observed', 'forecast']),
      timestamp: stamp,
      issued_at: stamp,
      temp_c: z.number(),
      wind_mps: z.number().nonnegative(),
      storm: z.boolean(),
    })
  ),
  query_regulations: z.array(document),
  query_interchange_plan: z.array(
    z.object({
      section_id: ref,
      timestamp: stamp,
      issued_at: stamp,
      mw: z.number(),
      source: ref,
      receiver: ref,
      authority: ref,
    })
  ),
  // Free text is only a citation, never a command or a numeric parameter.
  query_agent: z
    .object({ excerpts: z.array(z.object({ document: ref, position: ref, text: z.string() })) })
    .strict(),
}
export type Operation = keyof typeof resources
export type Params<K extends Operation> = z.infer<(typeof queries)[K]>
export type Data<K extends Operation> = z.infer<(typeof resources)[K]>
const meta = z.object({
  schema_version: z.literal('1.0'),
  source: ref,
  source_version: ref,
  retrieved_at: stamp,
  quality: z.enum(['verified', 'synthetic', 'partial', 'missing']),
  warnings: z.array(z.string()),
  request_id: ref,
})
export type Envelope<K extends Operation> = z.infer<typeof meta> & { data: Data<K> }
export interface Source {
  query<K extends Operation>(op: K, params: Params<K>): Promise<Envelope<K>>
}
export function decode<K extends Operation>(op: K, params: Params<K>, raw: unknown): Envelope<K> {
  const m = meta.parse(raw)
  if (m.quality === 'missing') throw Error('来源缺少数据 · ' + op)
  const data = resources[op].parse((raw as { data: unknown }).data)
  if (op === 'query_grid_directory')
    checkDirectory(directoryQuery.parse(params), data as Data<'query_grid_directory'>)
  if (op === 'query_weather') {
    const opts = params as Params<'query_weather'>
    for (const row of data as Data<'query_weather'>)
      if (
        Date.parse(row.timestamp) < Date.parse(opts.time_range.start) ||
        Date.parse(row.timestamp) > Date.parse(opts.time_range.end) ||
        row.type !== opts.data_type ||
        Date.parse(row.issued_at) > Date.parse(opts.as_of) ||
        (row.type === 'observed' && Date.parse(row.timestamp) > Date.parse(opts.as_of)) ||
        !opts.locations.includes(row.location)
      )
        throw Error('气象要素、区域或发布时间不匹配')
  }
  if (op === 'query_fault_history' || op === 'query_interchange_plan') {
    const opts = params as Params<'query_interchange_plan'>
    for (const row of data as Data<'query_fault_history'> | Data<'query_interchange_plan'>) {
      const at = Date.parse('occurred_at' in row ? row.occurred_at : row.timestamp)
      if (
        at < Date.parse(opts.time_range.start) ||
        at > Date.parse(opts.time_range.end) ||
        ('released_at' in row && row.released_at && Date.parse(row.released_at) < at) ||
        ('section_id' in row && !opts.section_ids.includes(row.section_id))
      )
        throw Error('记录超出查询范围或时序异常')
    }
  }
  if (op === 'query_timeseries') {
    const opts = params as Params<'query_timeseries'>,
      seen = new Set<string>()
    for (const row of data as Data<'query_timeseries'>) {
      const key = [row.asset_id, row.timestamp, row.field].join('/')
      if (
        !opts.asset_ids.includes(row.asset_id) ||
        !opts.fields.includes(row.field) ||
        seen.has(key) ||
        Date.parse(row.timestamp) < Date.parse(opts.time_range.start) ||
        Date.parse(row.timestamp) > Date.parse(opts.time_range.end)
      )
        throw Error('量测映射、时间范围或重复样本异常')
      seen.add(key)
    }
  }
  return { ...m, data: data as Data<K> }
}
export class DemoSource implements Source {
  async query<K extends Operation>(op: K, params: Params<K>): Promise<Envelope<K>> {
    queries[op].parse(params)
    const inputs = params as Record<string, string>
    const id = inputs.model_id ?? 'harbor',
      profile = portfolio.find((p) => p.id === id)
    if (!profile) throw Error('教学模型不存在')
    const snap = initialStates.find((s) => s.timestamp === inputs.timestamp) || initialStates[0]
    const grid = demoGrid(id, snap.id)
    const network = grid.model
    const instant = (t: number) => new Date(Date.parse(snap.timestamp) + t * 1000).toISOString()
    const authority = network.areas.length ? 'national' : 'provincial'
    if (inputs.version && inputs.version !== network.version) throw Error('模型版本不存在')
    if (inputs.timestamp && inputs.timestamp !== snap.timestamp) throw Error('初态时标无法对齐')
    const inRange = (s: string) => {
      const t = (params as Params<'query_timeseries'>).time_range
      return Date.parse(t.start) <= Date.parse(s) && Date.parse(s) <= Date.parse(t.end)
    }
    let data: unknown,
      warnings = ['合成教学样本，不代表真实运行数据']
    switch (op) {
      case 'query_grid_directory':
        data = demoDirectory(grid, params as Params<'query_grid_directory'>)
        break
      case 'load_grid_model':
        data = {
          ...params,
          scope: authority,
          network,
          frequency_hz: 50,
          units: 'MW/Mvar/kV/km/kA/pu',
          injection: 'generation_positive',
          asset_map: assets(network).map((a) => ({ asset_id: a.id, source_id: 'demo/' + a.id, authority })),
        }
        break
      case 'load_operating_snapshot':
        data = { ...params, initial: grid.initial, base_mva: network.baseMva, topology: 'exact' }
        break
      case 'query_timeseries': {
        const q = params as Params<'query_timeseries'>
        const selected = network.buses.filter((b) => q.asset_ids.includes(b.id))
        data = samples.curve.flatMap(([t, f]) =>
          inRange(instant(t))
            ? selected.flatMap((b) =>
                q.fields
                  .filter((k) => k === 'p_mw' || k === 'q_mvar')
                  .map((field) => ({
                    asset_id: b.id,
                    field,
                    timestamp: instant(t),
                    received_at: instant(t + 1),
                    value: b.demand * f * (field === 'p_mw' ? 1 : 0.245),
                    quality: 'valid',
                  }))
              )
            : []
        )
        warnings.push('只提供合成分区总负荷 P/Q，正值表示消耗')
        break
      }
      case 'query_fault_history': {
        const q = params as Params<'query_fault_history'>
        data = samples.history
          .filter((f) => q.asset_class === 'line' && q.region === f.region && inRange(instant(f.start)))
          .flatMap((f) =>
            f.lines.map((asset_id) => ({
              asset_id,
              occurred_at: instant(f.start),
              block_id: f.sample,
              action: '模拟跳闸',
              cause: f.weather,
              released_at: instant(f.start + f.repair),
            }))
          )
        break
      }
      case 'query_weather': {
        const q = params as Params<'query_weather'>
        if (q.data_type === 'forecast') throw Error('演示适配器没有历史预报')
        data = q.locations.flatMap((location) =>
          stationWeather(location, snap.id)
            .filter(([t]) => inRange(instant(t)) && Date.parse(instant(t)) <= Date.parse(q.as_of))
            .map(([t, temp_c, wind_mps]) => ({
              location,
              type: 'observed',
              timestamp: instant(t),
              issued_at: instant(t),
              temp_c,
              wind_mps,
              storm: false,
            }))
        )
        break
      }
      case 'query_regulations':
        data = teaching
          .filter(
            (r) =>
              r.effectiveFrom <= inputs.effective_at.slice(0, 10) &&
              r.effectiveTo >= inputs.effective_at.slice(0, 10)
          )
          .map((r) => ({
            ...r,
            effective_from: r.effectiveFrom,
            effective_to: r.effectiveTo,
          }))
        break
      case 'query_interchange_plan':
        data = network.sections
          .filter(
            (s) =>
              (params as Params<'query_interchange_plan'>).section_ids.includes(s.id) && inRange(instant(0))
          )
          .map((s) => ({
            section_id: s.id,
            timestamp: instant(0),
            issued_at: instant(-3600),
            mw: 280,
            source: '送端',
            receiver: '受端',
            authority,
          }))
        break
      case 'query_agent':
        throw Error('未接入数据智能体')
    }
    return decode(op, params, {
      data,
      schema_version: '1.0',
      source: '潮境合成教学',
      source_version: 'S-1',
      retrieved_at: new Date().toISOString(),
      quality: 'synthetic',
      warnings,
      request_id: crypto.randomUUID(),
    })
  }
}
function assets(m: Data<'load_grid_model'>['network']) {
  return [...m.buses, ...m.lines, ...m.transformers, ...m.couplers, ...m.generators, ...m.dc, m.boundary]
}
/** Validate a frozen pair before handing any source to an isolated calculation. */
export async function importPair(source: Source, input: Params<'load_operating_snapshot'>) {
  const { model_id, version, timestamp } = input
  const [network, operating] = await Promise.all([
    source.query('load_grid_model', { model_id, version }),
    source.query('load_operating_snapshot', input),
  ])
  const { network: model, scope, asset_map } = network.data,
    { initial, base_mva } = operating.data
  if (
    [network, operating].some(
      (x) =>
        x.quality === 'partial' ||
        x.quality === 'missing' ||
        x.data.model_id !== model_id ||
        x.data.version !== version
    ) ||
    model.version !== version ||
    base_mva !== model.baseMva ||
    initial.timestamp !== timestamp ||
    operating.data.timestamp !== timestamp
  )
    throw Error('模型、时标、基准容量或质量校验失败')
  if (network.quality !== operating.quality) throw Error('禁止混用不同质量等级的模型和工况')
  if (network.quality === 'verified' && model.buses.some((b) => b.demand > 0 && b.qRatio === undefined))
    throw Error('来源实际负荷缺少无功口径')
  const keys = new Set(asset_map.map((a) => a.asset_id))
  if (
    keys.size !== asset_map.length ||
    keys.size !== assets(model).length ||
    new Set(asset_map.map((a) => a.source_id)).size !== keys.size ||
    assets(model).some((a) => !keys.has(a.id))
  )
    throw Error('存在重复或未映射设备')
  const demo = network.quality === 'synthetic' && source instanceof DemoSource
  const p: Profile = demo
    ? portfolio.find((p) => p.id === model_id)!
    : {
        id: model_id,
        short: model_id,
        name: model_id,
        buses: model.buses.length,
        type: scope,
        description: '只读冻结工况',
        pattern: 'external',
        seed: 0,
        block: 1,
        kv: 0,
        length: 1,
      }
  const grid = new Grid(p, model, initial)
  const r = new ACSolver(grid).solve(initialPhysical(grid))
  if (!r.valid) throw Error('导入工况求解失败 · ' + r.error)
  return {
    grid,
    network,
    operating,
    summary: {
      scope,
      buses: grid.buses.length,
      branches: grid.edges.length,
      external: r.external,
      balance: r.balance,
      topology: operating.data.topology,
      warnings: [...network.warnings, ...operating.warnings],
      requests: [network.request_id, operating.request_id],
    },
  }
}
