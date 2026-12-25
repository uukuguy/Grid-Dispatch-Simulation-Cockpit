import { onsetMhz, type SwingTrace } from './swing'

type Series = (number | null)[]
export const absPeak = (trace: Series) => trace.reduce<number>((r, x) => Math.max(r, Math.abs(x ?? 0)), 0)
function spectrum(trace: Series, hz: number, start: number, n: number, f: number) {
  let re = 0,
    im = 0
  for (let i = 0; i < n; i++) {
    const sample = trace[start + i]
    if (sample == null) return null
    const p = (2 * Math.PI * i * f) / hz
    const w = sample * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)))
    re += w * Math.cos(p)
    im -= w * Math.sin(p)
  }
  return { angle: Math.atan2(im, re), amplitude: (4 * Math.hypot(re, im)) / n }
}

// This is a windowed spectral reading of the independent experiment, not a
// damping estimate or a claim of stability. Ignore weak/absent components.
export function analyseSwing(trace: SwingTrace, source: number, drive?: number) {
  const start = drive ? 0 : Math.round(0.64 * trace.hz)
  const n = drive ? Math.min(Math.round(trace.hz * 8), trace.length) : trace.length - start
  const origin = trace.frequency[source]
  let frequency = drive ?? 0,
    magnitude = 0
  if (!drive) {
    for (let k = Math.ceil((n * 0.1) / trace.hz); k <= (n * 2) / trace.hz; k++) {
      const freq = (k * trace.hz) / n
      const amplitude = spectrum(origin, trace.hz, start, n, freq)?.amplitude ?? 0
      if (amplitude > magnitude) {
        magnitude = amplitude
        frequency = freq
      }
    }
  }
  const base = spectrum(origin, trace.hz, start, n, frequency)
  const readings = trace.frequency.map((t) => {
    const samples = t.findIndex((v) => v != null && Math.abs(v) >= onsetMhz)
    const crossing =
      samples === -1 || t.slice(0, samples + 1).some((x) => x == null) ? null : samples / trace.hz
    const c = spectrum(t, trace.hz, start, n, frequency)
    const phase =
      !base || !c || frequency === 0 || base.amplitude < 0.02 || c.amplitude < 0.02
        ? null
        : ((((c.angle - base.angle) * 180) / Math.PI + 540) % 360) - 180
    return { crossing, phase, peak: absPeak(t) }
  })
  return {
    frequency,
    readings,
    peak: Math.max(1, ...readings.map((v) => v.peak)),
    peakMW: Math.max(1, ...trace.flow.map(absPeak)),
  }
}
