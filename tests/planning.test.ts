import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { Episode } from '../engine/episode'
import { CreateSchema, generate } from '../engine/scenario'
import { study, StudySchema } from '../engine/planning'
import type { Intent } from '../engine/commands'

const options = CreateSchema.parse({ model: 'lab', course: 'outage' })
const power: Intent = { kind: 'generator', target: 'G2', mw: 230 }
const tie: Intent = { kind: 'switch', target: 'L58:T', closed: true }
function simulate(e: Episode, steps: Intent[]) {
  return study(e, StudySchema.parse({ version: e.s.v, steps }))
}
test('side-by-side alternatives share a fixed horizon, preserve current state and respect ramp delays', () => {
  const e = Episode.reset(options)
  e.advance(45)
  const before = structuredClone(e.archive())
  const a = simulate(e, [tie, power])
  const b = simulate(e, [power])
  assert.equal(a.start, 45)
  assert.equal(a.end.t, 75)
  assert.equal(b.end.t, a.end.t)
  assert.equal(a.stages[0].t, 47)
  assert.equal(a.stages[1].t, 50)
  assert.equal(a.edges.L58.open, false)
  assert.equal(b.edges.L58.open, true)
  assert.notEqual(a.end.peak, b.end.peak)
  assert.deepEqual(e.archive(), before)
  assert.equal(e.receipts.size, 0)
  assert.deepEqual(simulate(e, [tie, power]), a)
  assert.throws(() => simulate(e, [{ ...tie, target: 'L24:T' }]), /第 1 步/)
  assert.throws(() => study(e, { version: 0, steps: [tie] }), /工况/)
})
test('no scheduled event, injected fault or future weather/load leaks into a trial', () => {
  const e = Episode.reset(options)
  e.advance(40)
  const q = simulate(e, [power])
  e.inject({ at: 44, type: 'trip', target: 'L58' })
  e.scenario.weather.push([45, 55, 10])
  e.scenario.curve = [
    [0, 1],
    [40, e.s.physical.factor / e.scenario.initial.factor],
    [41, 1.4],
  ]
  assert.deepEqual(simulate(e, [power]), { ...q, version: e.s.v })
  assert.equal(q.edges.L24.open, false)
  e.advance(5)
  assert.ok(e.s.physical.unavailable.L24)
  assert.ok(e.s.physical.unavailable.L58)
})
test('a bad sequence does not partially execute, including when a prior command would be accepted', () => {
  const e = Episode.reset(options)
  const before = structuredClone(e.archive())
  assert.throws(() => simulate(e, [power, tie, tie]), /第 3 步/)
  assert.deepEqual(e.archive(), before)
  assert.throws(() => simulate(e, [power, power, power, power, power]))
  assert.throws(() => simulate(e, [{ kind: 'ack', target: 'trip:L24' }]))
  assert.throws(() => simulate(e, []))
})
test('hidden and incomplete observations cannot be probed with hypothetical commands', () => {
  for (const e of [
    Episode.reset({ ...options, mode: 'exam' }),
    new Episode(generate(options, { latency: 2 })),
  ]) {
    assert.equal(e.observe().canStudy, false)
    assert.throws(() => simulate(e, [power]))
  }
  const e = new Episode(generate(options, { events: [{ at: 1, type: 'telemetry', target: 'B3' }] }))
  e.advance(1)
  assert.equal(e.observe().canStudy, false)
  assert.throws(() => simulate(e, [power]), /量测/)
  assert.throws(() => e.preview(power), /量测/)
})
