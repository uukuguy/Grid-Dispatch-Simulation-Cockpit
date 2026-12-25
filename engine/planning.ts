import { z } from 'zod'
import { CommandSchema } from './commands'
import type { Episode, Frame } from './episode'

// A decision board holds alternative dispatch sequences, never a reference
// solution. Every entry must pass the same permission, lock and delay checks
// as an actual command. Only the learner can choose to submit it afterwards.
export const StudySchema = z
  .object({
    version: z.number().int().nonnegative(),
    steps: z
      .array(CommandSchema.shape.intent.refine((i) => i.kind !== 'ack', '确认告警不参与潮流推演'))
      .min(1)
      .max(4),
  })
  .strict()

function point(frame: Frame) {
  const {
    s,
    m: { summary: a },
  } = frame
  return {
    t: s.t,
    unserved: a.unknown || a.unverified || !a.valid ? null : a.unserved,
    peak: a.peak,
    reserve: a.reserve,
    external: a.external,
    hot: a.hot,
    voltage: a.voltageCount,
    exchange: a.exchangeExceeded,
    low: a.reserveLow,
    agc: Math.abs(s.agc.shortfall) > 1e-5,
  }
}
export function study(ep: Episode, input: z.infer<typeof StudySchema>) {
  if (ep.s.v !== input.version) throw Error('工况已更新，请重新推演')
  if (ep.s.phase !== 'paused') throw Error('请先暂停再推演')
  const temp = ep.studyCopy()
  // Both boards use the same prediction horizon, irrespective of step count.
  const until = Math.min(ep.s.t + 30, ep.scenario.config.duration)
  const stages: ReturnType<typeof point>[] = []
  function advance(t: number) {
    if (t > temp.s.t) temp.advance(t - temp.s.t)
    if (!temp.current.m.summary.valid) throw Error('推演潮流未收敛，请重新评估组合')
  }
  for (const [j, intent] of input.steps.entries()) {
    const step = '第 ' + (j + 1) + ' 步 · '
    if (temp.end) throw Error(step + '已超出演练时长')
    const id = crypto.randomUUID()
    const receipt = temp.command({ id, version: temp.s.v, intent, ticket: '', reason: '推演' })
    if (receipt.status === 'rejected') throw Error(step + receipt.message)
    if (receipt.due == null || receipt.due > until) throw Error(step + '延时超出推演时段')
    advance(receipt.due)
    const result = temp.receipts.get(id)!
    if (result.status !== 'executed') throw Error(step + result.message)
    stages.push(point(temp.current))
  }
  advance(until)
  const end = temp.current.m
  let energy = 0,
    thermal = 0,
    unknown = false,
    worst = 0,
    dead = 0
  // At a shared timestamp report the last measurement after all instantaneous
  // actions. Keep all intermediate solutions in the extrema above the chart.
  const trace: ReturnType<typeof point>[] = []
  for (const [j, frame] of temp.frames.entries()) {
    const duration = (temp.frames[j + 1]?.s.t ?? until) - frame.s.t
    const a = point(frame)
    if (trace.at(-1)?.t === a.t) trace.pop()
    trace.push(a)
    unknown ||= a.unserved == null
    worst = Math.max(worst, a.peak ?? 0)
    dead = Math.max(dead, a.unserved ?? 0)
    energy += ((a.unserved ?? 0) * duration) / 3600
    if (a.hot) thermal += duration
  }
  return {
    version: ep.s.v,
    start: ep.s.t,
    stages,
    trace,
    end: point(temp.current),
    exposure: { energy: unknown ? null : energy, thermal, peak: worst, unserved: unknown ? null : dead },
    // The map needs only the same public backbone measurements as Live.
    edges: Object.fromEntries([
      ...end.network.edges.map(
        (e) =>
          [e.id, { p: e.p, loading: e.loading, open: e.unavailable || !e.positions.every(Boolean) }] as const
      ),
      ...end.dc.map(
        (d) =>
          [
            d.id,
            { p: d.p, loading: d.p == null ? null : (Math.abs(d.p) * 100) / d.limit, open: !d.online },
          ] as const
      ),
    ]),
    zones: Object.fromEntries(Object.entries(end.zones).map(([k, z]) => [k, z.unknown ? null : z.unserved])),
  }
}
export type Study = ReturnType<typeof study>
