import type { SwingTrace, SwingNetwork } from './swing'
type Series = (number | null)[]
export const windowSeconds = 8
export const bands = Array.from({ length: windowSeconds * 2 }, (_, j) => (j + 1) / windowSeconds)
export type Harmonic = { a: number; b: number; magnitude: number; phase: number }

// Orthogonal projections on exactly eight seconds, without double-counting
// the sample at the right end. Never bridge gaps or treat null as zero.
export function harmonic(row: Series, hz: number, hertz: number, start: number): Harmonic | null {
  const length = hz * windowSeconds
  if (!Number.isInteger(start) || start < 0 || start + length > row.length || !bands.includes(hertz))
    return null
  let a = 0,
    b = 0
  for (let t = start; t < start + length; t++) {
    const value = row[t]
    if (value == null || !Number.isFinite(value)) return null
    const angle = (t * 2 * Math.PI * hertz) / hz
    a += value * Math.cos(angle)
    b += value * Math.sin(angle)
  }
  a *= 2 / length
  b *= 2 / length
  return { a, b, magnitude: Math.hypot(a, b), phase: (Math.atan2(-b, a) * 180) / Math.PI }
}
export function component(signal: Harmonic | null, hz: number, hertz: number, n: number): Series {
  return Array.from({ length: n }, (_, i) => {
    if (!signal) return null
    const p = (2 * Math.PI * i * hertz) / hz
    return signal.a * Math.cos(p) + signal.b * Math.sin(p)
  })
}
export function relativePhase(a: Harmonic | null, b: Harmonic | null) {
  return !a || !b || Math.min(a.magnitude, b.magnitude) < 1e-9
    ? null
    : ((a.phase - b.phase + 540) % 360) - 180
}
// Average active component of oscillatory energy transfer: <ΔP dθ/dt>.
// Positive follows the branch definition. Averaging both end speeds avoids
// assigning reversible line storage to one end. This does not use ground truth,
// infer an emitter, model Q-V effects, or represent operational protection.
export function activeTransfer(p: Harmonic | null, a: Harmonic | null, b: Harmonic | null) {
  if (!p || !a || !b) return null
  const gain = (a.magnitude + b.magnitude) * p.magnitude
  if (gain < 1e-14) return 0
  const pair = p.a * (a.a + b.a) + p.b * (a.b + b.b)
  return Math.abs(pair) < 1e-6 * gain ? 0 : (Math.PI * pair) / 2000
}
export function measure(net: SwingNetwork, trace: SwingTrace, band: number, early = false) {
  const start = early ? 0 : trace.length - 1 - windowSeconds * trace.hz
  const at = (row: Series) => harmonic(row, trace.hz, band, start)
  const stations = trace.frequency.map(at),
    lines = trace.flow.map(at)
  const direction = net.edges.map((e, i) =>
    e.state === 'on' ? activeTransfer(lines[i], stations[e.a], stations[e.b]) : null
  )
  const wave = (s: Harmonic | null) => component(s, trace.hz, band, trace.length)
  const filtered: SwingTrace = { ...trace, frequency: stations.map(wave), flow: lines.map(wave) }
  return { start, stations, lines, direction, filtered }
}
export function timedPeriod(a: number, b: number, hz: number) {
  const seconds = Math.abs(a - b) / hz
  return { seconds, frequency: seconds > 0 ? 1 / seconds : null }
}
