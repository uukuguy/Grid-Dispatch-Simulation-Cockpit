import type { SwingTrace } from '../../engine/swing'

// The expanding circles encode the *origin's* record only. They are a radial
// strip chart in drawing units, never a travel-time estimator. Time comes
// solely from the instrument, including while paused, stepping or seeking.
export type Crest = { tick: number; delta: number; strength: number }
export function crests(trace: SwingTrace, source: number): Crest[] {
  const channel = trace.frequency[source]
  if (!channel || trace.origin !== 'teaching') return []
  const maximum = channel.reduce<number>((a, x) => Math.max(a, Math.abs(x ?? 0)), 0)
  if (!maximum) return []
  const events: Crest[] = []
  for (let i = 1; i < channel.length - 1; i++) {
    const v = channel[i],
      a = channel[i - 1],
      b = channel[i + 1]
    if (a == null || b == null || v == null || Math.abs(v) < Math.max(0.02, maximum * 0.006)) continue
    if ((v > 0 && v >= a && v > b) || (v < 0 && v <= a && v < b))
      events.push({ tick: i, delta: v, strength: Math.sqrt(Math.abs(v) / maximum) })
  }
  return events
}
export function wavefronts(events: Crest[], sample: number, hz: number, reach: number) {
  // Radius is intentionally in SVG units. Never infer arrival at another
  // station from it. Wait for a subsequent sample to confirm a local extremum.
  const fronts = []
  for (const c of events) {
    if (c.tick >= sample) break
    const radius = 23 + (310 * (sample - c.tick)) / hz
    if (radius > reach) continue
    const gain = Math.min(1, (radius - 23) / 45) * Math.min(1, (reach - radius) / 160)
    fronts.push({ ...c, radius, alpha: (gain * Math.sqrt(c.strength)) / (1 + radius / 1100) })
  }
  return fronts
}

// Fixed scales over one capture. Faint responses stay distinguishable on
// a dark map without constantly stretching the range as a wave dies out.
type Colour = [number, number, number]
const low: Colour = [79, 108, 127],
  positive: Colour = [93, 239, 255],
  negative: Colour = [255, 177, 98]
const blend = (a: Colour, b: Colour, t: number) =>
  'rgb(' + a.map((x, k) => Math.round(x + (b[k] - x) * t)).join(',') + ')'
export function response(value: number | null, extent: number, signed = true) {
  if (value == null || !Number.isFinite(value)) return { gain: 0, ink: '#819bad', text: '#879ead' }
  const gain = Math.sqrt(Math.min(1, Math.abs(value) / Math.max(1, extent)))
  const hue = signed && value < 0 ? negative : positive
  return { gain, ink: blend(low, hue, gain), text: blend([184, 202, 215], hue, Math.min(1, 1.35 * gain)) }
}
