import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Episode } from '../engine/episode'
import { CreateSchema } from '../engine/scenario'
import { allocation, availableUnits } from '../engine/redispatch'
import { study } from '../engine/planning'

const opts = CreateSchema.parse({ model: 'lab', course: 'outage' })
test('a two-generator transfer conserves the target sum but the paths differ', () => {
  const ep = Episode.reset(opts)
  const o = ep.observe()
  const pair = allocation(o, [], 'G2', 'G3')!
  assert.equal(pair.max, 76)
  const result = [true, false].map((up) => {
    const steps = pair.targets(37, up)
    assert.equal(steps[0].target, up ? 'G3' : 'G2')
    assert.equal(
      steps.reduce((s, i) => s + (i.kind === 'generator' ? i.mw : 0), 0),
      372
    )
    const forecast = study(ep, { version: o.version, steps })
    assert.ok(forecast.trace.every((p, i) => i === 0 || forecast.trace[i - 1].t < p.t))
    assert.equal(forecast.trace[0].t, ep.s.t)
    assert.deepEqual(forecast.trace.at(-1), forecast.end)
    return forecast
  })
  assert.deepEqual(result[0].end, result[1].end)
  assert.ok(
    Math.abs(
      result[0].trace.find((x) => x.t === 5)!.external! - result[1].trace.find((x) => x.t === 5)!.external!
    ) > 18
  )
  assert.deepEqual(ep.observe(), o)
  for (const x of [0, -5, 1.5, 77, NaN]) assert.throws(() => pair.targets(x, true))
})
test('a drag cannot include a pending, offline, controlled, locked or out-of-area unit', () => {
  const ep = Episode.reset(opts)
  const o = ep.observe()
  assert.equal(availableUnits(o, []).length, 3)
  assert.ok(!allocation(o, [], 'G1', 'G1'))
  const [a, b] = allocation(o, [], 'G2', 'G3')!.targets(7, true)
  assert.ok(!allocation(o, [a], 'G3', 'G1'))
  assert.ok(!allocation(o, [b], 'G1', 'G2'))
  assert.ok(!allocation(o, [b, b, b], 'G1', 'G3'))
  ep.command({ intent: a, id: 'later', version: o.version, reason: '', ticket: '' })
  assert.ok(!allocation(ep.observe(), [], 'G2', 'G3'))
  o.units[0].online = false
  o.agc.enabled = true
  o.agc.weights.G2 = 1
  o.units[2].lock = '闭锁'
  assert.equal(availableUnits(o, []).length, 0)
  const local = ep.observe()
  local.authority = { joint: true, prefix: 'A4-', lead: 'A4', desks: ['A4'], label: 'x', multiplier: 1 }
  assert.equal(availableUnits(local, []).length, 0)
})
