import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { Episode } from '../engine/episode'
import { generate, CreateSchema } from '../engine/scenario'
import { evaluate } from '../engine/evaluation'
import { mission } from '../engine/mission'
import { courses, drill } from '../scripts/drill'

const start = (course = 'outage') => Episode.reset(CreateSchema.parse({ course, model: 'lab' }))
test('practice milestones require actual dispatch and a fully observed hold', () => {
  const ep = start()
  const init = mission(ep)!
  assert.equal(init.stars, 0)
  assert.equal(init.focus, undefined)
  assert.equal(init.first, undefined)
  ep.advance(45)
  assert.equal(mission(ep)?.focus, 'L24')
  ep.command({
    version: ep.s.v,
    id: 'ack',
    intent: { kind: 'ack', target: 'trip:L24' },
    reason: '已确认',
    ticket: '',
  })
  assert.equal(mission(ep)?.stars, 1)
  ep.advance(3)
  ep.finish()
  const r = evaluate(ep)
  assert.equal(r.mission?.stars, 1)
  assert.equal(r.scores.efficiency, null)
  assert.equal(r.metrics.response, null)
  assert.equal(mission(ep, 0)?.stars, 0)
  assert.equal(mission(ep, 0)?.focus, undefined)
})
test('unverified islands and numerical failures never receive a zero ENS or safety pass', () => {
  const ep = start()
  for (const [n, target] of ['L36:F', 'L65:F'].entries())
    ep.command({
      id: 'open-' + n,
      version: ep.s.v,
      intent: { kind: 'switch', target, closed: false },
      ticket: 'TG',
      reason: '隔离测试',
    })
  ep.advance(2)
  assert.equal(ep.current.m.summary.unverified, 1)
  ep.finish()
  const r = evaluate(ep)
  assert.equal(r.scores.safety, null)
  assert.equal(r.metrics.ens, null)
  assert.equal(r.curve.at(-1)?.unserved, null)
  const b = start()
  b.advance(44)
  b.solver.options.iterations = 1
  b.advance(1)
  assert.equal(b.s.phase, 'exception')
  assert.ok(b.s.physical.unavailable.L24)
  assert.equal(b.current.m.summary.external, null)
  assert.ok(b.current.m.network.buses.every((item) => item.vm === null))
  b.finish()
  assert.equal(evaluate(b).scores.safety, null)
  assert.equal(evaluate(b).status, '需复核')
})
test('reserve lesson reaches an actual shortfall and the reported ramp follows measured state', () => {
  const ep = start('reserve')
  ep.advance(85)
  assert.ok(ep.current.m.summary.reserveLow)
  const r = evaluate(drill('reserve'))
  assert.ok(r.metrics.reserve > 0)
  const action = r.actions.find((a) => a.command.intent.kind === 'generator')!
  assert.equal(action.followUp!.pBefore, 104)
  assert.equal(action.followUp!.pAfter, 168)
  assert.ok(action.followUp!.state.t > action.after.t)
})
test('exam, custom script, missing rules and failed confirmations do not award mastery', () => {
  const exam = Episode.reset(CreateSchema.parse({ model: 'lab', mode: 'exam' }))
  assert.equal(mission(exam), undefined)
  const custom = new Episode(generate(CreateSchema.parse({ model: 'lab' }), { events: [] }))
  assert.equal(mission(custom), undefined)
  const a = drill('sequence')
  assert.equal(evaluate(a).mission?.stars, 3)
  a.scenario.rules = []
  assert.notEqual(evaluate(a).mission?.stars, 3)
  const b = start()
  b.advance(110)
  assert.ok(mission(b)?.items[0].missed)
})
for (const course of courses.filter((k) => k !== 'intertie'))
  test('verified teaching path / ' + course, () => {
    const ep = drill(course, 'harbor')
    const r = evaluate(ep)
    assert.equal(ep.s.phase, 'truncated')
    assert.equal(r.coverage, 1)
    assert.equal(r.mission?.stars, 3, JSON.stringify(r.mission))
    assert.ok(r.actions.length)
    assert.ok(r.actions.every((a) => a.status === 'executed'))
    assert.equal(r.conditions.filter((f) => f.verdict === '不符合').length, 0)
  })
