import { z } from 'zod'
import { nominalHz, type SwingNetwork, type SwingTrace } from './swing'

// Optional read-only interface for an already authorised in-network adapter.
// The external trial has no PMU transport or credentials.
export type PmuQuery = {
  scope: string
  topologyVersion: number
  startMs: number
  endMs: number
  asOfMs: number
}
export interface PmuSource {
  readWindow(query: PmuQuery): Promise<unknown>
}
const time = z.number().int().nonnegative()
const sample = z
  .object({
    asset: z.string().min(1).max(80),
    values: z.array(z.number().finite().nullable()).min(1).max(6001),
  })
  .strict()
const windowSchema = z
  .object({
    schema: z.literal('pmu-window-1'),
    scope: z.string().min(1).max(80),
    topologyVersion: z.number().int().nonnegative(),
    startMs: time,
    publishedMs: time,
    samplesPerSec: z.union([z.literal(25), z.literal(50), z.literal(100)]),
    count: z.number().int().min(2).max(6001),
    nominalHz: z.literal(nominalHz),
    frequencyHz: z.array(sample).min(1).max(64),
    // Upstream adapter supplies signed deviations relative to an identified
    // base flow in the topology snapshot. Missing or invalid quality = null.
    incrementalMW: z.array(sample).max(200),
  })
  .strict()
export async function readPmu(source: PmuSource, query: PmuQuery, net: SwingNetwork): Promise<SwingTrace> {
  if (
    ![query.startMs, query.endMs, query.asOfMs].every((t) => Number.isSafeInteger(t) && t >= 0) ||
    query.startMs >= query.endMs ||
    query.endMs > query.asOfMs ||
    query.endMs - query.startMs > 60000 ||
    query.scope !== net.scope ||
    query.topologyVersion !== net.version
  )
    throw Error('同步量测查询范围或版本无效')
  const w = windowSchema.parse(await source.readWindow({ ...query }))
  const end = w.startMs + (1000 * (w.count - 1)) / w.samplesPerSec
  if (
    w.scope !== query.scope ||
    w.topologyVersion !== net.version ||
    w.startMs !== query.startMs ||
    end !== query.endMs ||
    w.publishedMs > query.asOfMs ||
    w.publishedMs < end
  )
    throw Error('同步量测时标或拓扑版本不一致')
  function series(
    inputs: typeof w.frequencyHz,
    assets: { id: string }[],
    valid: (i: number) => boolean,
    scale: (v: number) => number
  ) {
    const seen = new Set<string>()
    const result = assets.map(() => Array<number | null>(w.count).fill(null))
    for (const { asset, values } of inputs) {
      const i = assets.findIndex((a) => a.id === asset)
      if (i < 0 || seen.has(asset) || values.length !== w.count)
        throw Error('同步量测映射重复、未知或样本数错误')
      seen.add(asset)
      if (valid(i))
        result[i] = values.map((v) => {
          if (v === null) return null
          const x = scale(v)
          if (!Number.isFinite(x)) throw Error('同步量测值超出范围')
          return x
        })
    }
    return result
  }
  const frequency = series(
    w.frequencyHz,
    net.nodes,
    (i) => net.nodes[i].available,
    (v) => (v - nominalHz) * 1000
  )
  if (!frequency.some((row) => row.some((x) => x != null))) throw Error('此时窗没有有效测点')
  const flow = series(
    w.incrementalMW,
    net.edges,
    (i) => net.edges[i].state === 'on',
    (v) => v
  )
  return { origin: 'pmu', hz: w.samplesPerSec, length: w.count, frequency, flow }
}
