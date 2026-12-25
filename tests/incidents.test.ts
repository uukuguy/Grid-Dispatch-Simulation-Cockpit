import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Episode } from '../engine/episode'
import { courses, CreateSchema, generate } from '../engine/scenario'
import { evaluate } from '../engine/evaluation'
import { mission } from '../engine/mission'
import { drill } from '../scripts/drill'
import { reproduce } from '../server/reproduce'

const series = courses.filter((c) => c.kind === '挑战')
const island = (seed = 20261224) =>
  Episode.reset(CreateSchema.parse({ model: 'isles', course: 'alert-isles', seed }))
test('one emergency per dispatch desk, seed-specific continuation and no instructor script in the catalogue', () => {
  assert.equal(series.length, 9)
  assert.equal(new Set(series.map((c) => c.model)).size, 9)
  for (const card of series) {
    for (const name of ['alternatives', 'events', 'rubric', 'sample', 'hint', 'seed'])
      assert.equal(name in card, false)
    assert.ok(card.tag && card.challenge?.orders)
  }
  const a = island(),
    b = island(2026)
  assert.notDeepEqual(a.scenario.events, b.scenario.events)
  assert.deepEqual(a.scenario.events, island().scenario.events)
  a.advance(40)
  b.advance(40)
  assert.deepEqual(a.s.physical, b.s.physical)
  assert.ok(a.current.m.summary.unserved > 230)
  assert.equal(a.observe().alarms.filter((a) => a.id.startsWith('loss:')).length, 4)
  assert.doesNotMatch(JSON.stringify(a.observe()), /alternatives|20261224|restoreTelemetry|alert-isles-2/)
})
test('risk integrates intervals, not alarm counts. It cannot be undone by late recovery', () => {
  const ep = island()
  ep.advance(40)
  const at = ep.s.v
  const send = (id: string, intent: import('../engine/commands').Intent) =>
    ep.command({ id, intent, version: ep.s.v, ticket: 'S-01', reason: '处置' })
  send('ack', { kind: 'ack', target: 'trip:L107' })
  ep.advance(26)
  assert.equal(mission(ep)?.budget?.exposure, 26)
  assert.equal(mission(ep)?.budget?.used, 0)
  send('tie', { kind: 'switch', target: 'L57:T', closed: true })
  ep.advance(2)
  assert.equal(mission(ep)?.budget?.exposure, 28)
  assert.equal(mission(ep)?.budget?.used, 1)
  ep.advance(200)
  const final = evaluate(ep)
  assert.equal(final.mission?.stars, 2)
  assert.equal(final.mission?.budget?.spent, true)
  assert.equal(mission(ep, at)?.budget?.exposure, 0)
  assert.equal(mission(ep, at)?.budget?.used, 0)
  assert.equal(mission(ep, at)?.budget?.spent, false)
  assert.equal(reproduce(ep.archive()).ep.s.t, ep.s.t)
})
test('different power allocations can meet the same challenge without matching a reference sequence', () => {
  const a = drill('alert-plains')
  const b = Episode.reset(CreateSchema.parse({ model: 'plains', course: 'alert-plains' }))
  let i = 0
  function dispatch(intent: import('../engine/commands').Intent) {
    const r = b.command({ id: 'b-' + ++i, version: b.s.v, intent, ticket: '', reason: '调配' })
    assert.notEqual(r.status, 'rejected', r.message)
  }
  b.advance(30)
  dispatch({ kind: 'ack', target: 'derate:G5' })
  dispatch({ kind: 'generator', target: 'G1', mw: b.s.physical.units.G1.p + 38 })
  b.advance(48)
  dispatch({ kind: 'ack', target: 'trip:G4' })
  dispatch({ kind: 'generator', target: 'G2', mw: b.s.physical.units.G2.p + 85 })
  b.advance(200)
  assert.notEqual(a.s.physical.units.G1.p, b.s.physical.units.G1.p)
  assert.equal(evaluate(a).mission?.stars, 3)
  assert.equal(evaluate(b).mission?.stars, 3)
})
test('an authored script and an exam cannot earn challenge stars', () => {
  const opts = CreateSchema.parse({ course: 'alert-isles', model: 'isles' })
  const ep = new Episode(generate(opts, { events: [] }))
  assert.equal(mission(ep), undefined)
  const exam = Episode.reset({ ...opts, mode: 'exam' })
  assert.equal(mission(exam), undefined)
  assert.doesNotMatch(JSON.stringify(exam.observe()), /灯塔熄灭|alert-isles|三岛复电/)
})
test('watch stops on the actual control boundary, respects risk allowance, hold and preserves replay', async () => {
  const { watch } = await import('../engine/watch')
  const late = island()
  watch(late)
  assert.equal(late.s.t, 40)
  watch(late)
  assert.equal(late.s.t, 64)
  assert.equal(mission(late)?.budget?.exposure, 24)
  assert.equal(mission(late)?.budget?.spent, false)
  const ep = island()
  ep.advance(40)
  ep.command({
    id: 'a',
    version: ep.s.v,
    intent: { kind: 'ack', target: 'trip:L107' },
    ticket: '',
    reason: '',
  })
  ep.command({
    id: 'b',
    version: ep.s.v,
    intent: { kind: 'switch', target: 'L57:T', closed: true },
    ticket: 'T',
    reason: '试验',
  })
  watch(ep)
  assert.equal(ep.s.t, 42)
  assert.equal(ep.s.pending.length, 0)
  watch(ep)
  assert.equal(ep.s.t, 72)
  assert.equal(mission(ep)?.hold, 30)
  const at72 = mission(ep)!.progress
  assert.equal(at72.reached, 6)
  const held = at72.list.find((p) => p.id === 'hold')!.anchor!
  assert.equal(held.t, 72)
  assert.equal(mission(ep, held.v - 1)!.progress.reached, 5)
  watch(ep)
  assert.equal(ep.s.t, 80)
  assert.equal(ep.s.physical.missing.B11, true)
  assert.equal(mission(ep)?.hold, 0)
  const gap = mission(ep)!.progress
  assert.equal(gap.reached, at72.reached)
  assert.equal(gap.lost, 2)
  assert.ok(gap.gap)
  assert.equal(gap.list.find((p) => p.id === 'supply')!.live, true)
  assert.deepEqual(gap.list.find((p) => p.id === 'hold')!.anchor, held)
  watch(ep)
  assert.equal(ep.s.t, 107)
  assert.equal(ep.s.physical.missing.B11, false)
  for (let i = 0; i < 10 && !ep.end; i++) watch(ep)
  assert.equal(ep.s.t, 205)
  assert.deepEqual(mission(ep, held.v)!.progress, at72)
  const done = evaluate(ep).mission!
  assert.equal(done.stars, 3)
  assert.deepEqual(done.progress.list.find((p) => p.id === 'hold')!.anchor, held)
  assert.equal(done.progress.lost, 0)
  assert.equal(reproduce(ep.archive()).checked, ep.frames.length)
  assert.throws(() => watch(ep), /暂停/)
  const options = CreateSchema.parse({ model: 'lab' })
  for (const blocked of [
    Episode.reset(options),
    Episode.reset({ ...options, mode: 'exam' }),
    new Episode(generate(ep.scenario.opts, { latency: 2 })),
  ])
    assert.throws(() => watch(blocked), /暂停/)
})
