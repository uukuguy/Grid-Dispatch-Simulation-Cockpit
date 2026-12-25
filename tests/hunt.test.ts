import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Episode } from '../engine/episode'
import { CreateSchema } from '../engine/scenario'
import { Investigation, candidateGroups, type Readout } from '../engine/hunt'
import { harmonic, measure, activeTransfer, timedPeriod } from '../engine/waveMeter'
import type { SwingTrace } from '../engine/swing'

test('cursors measure a cycle, selected harmonic rejects a stronger neighbouring tone and directional evidence reverses', () => {
  const t = Array.from({ length: 1001 }, (_, i) => (2 * Math.PI * i) / 50)
  const x = t.map((z) => 2 * Math.cos(0.625 * z) + 5 * Math.sin(0.5 * z))
  const y = t.map((z) => 7 * Math.cos(0.625 * z))
  const a = harmonic(x, 50, 0.625, 600),
    b = harmonic(y, 50, 0.625, 600)
  assert.ok(Math.abs(a!.magnitude - 2) < 1e-10)
  assert.ok(activeTransfer(a, b, b)! > 0)
  assert.ok(
    activeTransfer(
      a,
      harmonic(
        y.map((v) => -v),
        50,
        0.625,
        600
      ),
      null
    ) === null
  )
  assert.ok(
    activeTransfer(
      harmonic(
        x.map((v) => -v),
        50,
        0.625,
        600
      ),
      b,
      b
    )! < 0
  )
  assert.equal(harmonic([...x.slice(0, 640), null, ...x.slice(641)], 50, 0.625, 600), null)
  assert.deepEqual(timedPeriod(120, 220, 50), { seconds: 2, frequency: 0.5 })
  assert.equal(timedPeriod(1, 1, 50).frequency, null)
})
function inputs(level: 1 | 2 | 3) {
  return { scope: 'harbor', version: 0, level }
}
function open(ep: Episode, level: 1 | 2 | 3) {
  return new Investigation(ep, inputs(level), 34)
}
function linePhasors(v: Readout, hz: number) {
  return v.trace.flow.map((t) => harmonic(t, v.trace.hz, hz, v.trace.length - 1 - 8 * v.trace.hz))
}
test('all three difficulty levels can be resolved from visible measurements alone with no origin in the prompt', () => {
  const ep = Episode.reset(CreateSchema.parse({ model: 'harbor' }))
  const before = structuredClone(ep.archive())
  for (const difficulty of [1, 2, 3] as const) {
    const task = open(ep, difficulty),
      start = task.open(ep)
    assert.equal(start.count, 2295)
    assert.doesNotMatch(
      JSON.stringify(start),
      /B\d+D\d+\.\d+|"(?:tones|sources|answer|seed|target|solution|site|sourceId)"/
    )
    let best = 0,
      feeder = ''
    for (const zone of start.view.next) {
      if (!zone) continue
      const views = task.read(ep, zone)
      const p = linePhasors(views, start.band)
      views.net.edges.forEach((edge, j) => {
        const next = views.next[edge.b]
        if (next && p[j] && p[j]!.magnitude > best) {
          feeder = next
          best = p[j]!.magnitude
        }
      })
    }
    assert.ok(feeder && best > 0)
    const local = task.read(ep, feeder)
    const p = linePhasors(local, start.band)
    const candidates = local.net.nodes
      .map((n, i) => {
        let a = 0,
          b = 0
        local.net.edges.forEach((edge, j) => {
          const sign = edge.a === i ? 1 : edge.b === i ? -1 : 0
          a += sign * (p[j]?.a ?? 0)
          b += sign * (p[j]?.b ?? 0)
        })
        return { id: n.id, score: i ? Math.hypot(a, b) : 0 }
      })
      .sort((a, b) => b.score - a.score)
    const match = task.answer(ep, candidates[0].id)
    assert.ok(match.correct)
    assert.equal(match.sources.length, difficulty)
    assert.equal(match.sources[0].hz, start.band)
    assert.ok(match.sources.every((s) => s.path.bus.includes('D')))
    if (difficulty === 3) assert.equal(match.sources[2].path.feeder, feeder)
    assert.deepEqual(task.answer(ep, candidates[0].id), match)
    assert.throws(() => task.answer(ep, candidates[1].id), /锁定/)
    const sampled: SwingTrace = measure(local.net, local.trace, start.band).filtered
    assert.equal(sampled.length, 1001)
  }
  assert.deepEqual(before, ep.archive())
})
test('the hunt excludes disconnected loads, unmeasured data, stale snapshots and exams', () => {
  const ep = Episode.reset(CreateSchema.parse({ model: 'isles', course: 'alert-isles' }))
  const opts = { ...inputs(1), scope: 'isles' }
  const initial = candidateGroups(ep, opts)
  ep.advance(40)
  assert.throws(() => candidateGroups(ep, opts), /工况/)
  assert.ok(candidateGroups(ep, { ...opts, version: ep.s.v }).size < initial.size)
  ep.advance(40)
  assert.throws(() => candidateGroups(ep, { ...opts, version: ep.s.v }), /量测/)
  assert.throws(() => open(Episode.reset(CreateSchema.parse({ model: 'harbor', mode: 'exam' })), 1))
})
