import test from 'node:test'
import { strict as assert } from 'node:assert'
import { Episode } from '../engine/episode'
import { generate, CreateSchema } from '../engine/scenario'
import { evaluate } from '../engine/evaluation'
import { mission } from '../engine/mission'
import { checkModel, ModelSchema } from '../engine/model'
import { playShift, recordShift } from '../engine/portable'
import { study } from '../engine/planning'
import { reproduce } from '../server/reproduce'
import type { Intent } from '../engine/commands'

const settings = CreateSchema.parse({ model: 'lab', course: 'outage' })
const order = (e: Episode, intent: Intent) =>
  e.command({ id: crypto.randomUUID(), version: e.s.v, intent, reason: '模拟调节', ticket: 'Q-1' }, 'local')
const volt = (pu: number, target = 'G1'): Extract<Intent, { kind: 'voltage' }> => ({
  kind: 'voltage',
  target,
  pu,
})
const bus = (e: Episode) => e.observe().network.buses.find((b) => b.id === 'B1')!
test('voltage orders are delayed, change measured V and Q, and survive branching, tape and replay', () => {
  const e = Episode.reset(settings)
  const before = structuredClone(e.archive()),
    initial = bus(e).vm
  const trial = study(e, { version: 0, steps: [volt(1.032)] })
  assert.equal(trial.stages[0].t, 2)
  assert.deepEqual(e.archive(), before)
  const receipt = order(e, volt(1.032))
  assert.equal(receipt.status, 'pending')
  assert.equal(receipt.due, 2)
  assert.equal(order(e, { kind: 'generator', target: 'G1', mw: 166 }).status, 'rejected')
  e.advance(1)
  assert.equal(bus(e).vm, initial)
  e.advance(1)
  assert.equal(e.receipts.get(receipt.command.id)?.status, 'executed')
  const reading = e.observe().units.find((u) => u.id === 'G1')!
  assert.equal(reading.voltageTarget, 1.032)
  assert.equal(reading.target, before.frames[0].s.physical.units.G1.p)
  assert.equal(reading.vm, initial)
  assert.ok(Math.abs(bus(e).vm! - 1.032) < 1e-7)
  assert.notEqual(reading.q, before.frames[0].m.units.find((u) => u.id === 'G1')?.q)
  assert.equal(e.restore(0).s.physical.units.G1.voltageTarget, undefined)
  e.finish()
  const copy = playShift(recordShift(e.archive(), new Date().toISOString()))
  assert.equal(bus(copy).vm, bus(e).vm)
  assert.equal(reproduce(e.archive()).checked, e.frames.length)
})
test('an unconfigured, stale, locked, invalid or out-of-band voltage request cannot move a setpoint', () => {
  const e = Episode.reset(settings)
  for (const pu of [0.989, 1.041, 1.0315, 1.025]) assert.equal(order(e, volt(pu)).status, 'rejected')
  assert.equal(order(e, volt(1.03, 'B1')).status, 'rejected')
  e.inject({ at: 1, target: 'G1', type: 'lock' })
  const pending = order(e, volt(1.035))
  assert.equal(pending.status, 'pending')
  e.advance(2)
  assert.equal(e.receipts.get(pending.command.id)?.status, 'failed')
  assert.equal(e.s.physical.units.G1.voltageTarget, undefined)
  const sc = generate(settings)
  sc.model.generators[0].voltageControl = { min: 1.03, max: 1.04 }
  assert.throws(() => checkModel(sc.model, sc.initial), /调压范围/)
  assert.equal(
    ModelSchema.safeParse({
      ...sc.model,
      generators: [{ ...sc.model.generators[0], voltageControl: { min: 0, max: 1 } }],
    }).success,
    false
  )
  delete sc.model.generators[0].voltageControl
  assert.match(order(new Episode(sc), volt(1.03)).message, /未配置/)
})
test('reactive saturation keeps the requested setpoint distinct from the AC voltage', () => {
  const sc = generate(settings)
  Object.assign(sc.model.generators[0], { qmin: -1, qmax: 1 })
  const e = new Episode(sc)
  assert.equal(order(e, volt(1.04)).status, 'pending')
  e.advance(2)
  const u = e.observe().units.find((u) => u.id === 'G1')!
  assert.equal(u.voltageTarget, 1.04)
  assert.ok(Math.abs(u.q! - 1) < 1e-5)
  assert.ok(bus(e).vm! < 1.039)
  assert.equal(e.observe().summary.valid, true)
})
test('a delayed recovery cannot erase prior risk or earn a handover star, but legacy tapes keep their terms', () => {
  const e = Episode.reset(settings)
  e.advance(45)
  order(e, { kind: 'ack', target: 'trip:L24' })
  const at = e.s.v
  e.advance(90)
  assert.equal(mission(e)?.dutyRisk?.exposure, 90)
  assert.equal(mission(e)?.dutyRisk?.overBudget, undefined)
  e.advance(5)
  assert.equal(mission(e)?.dutyRisk?.overBudget?.t, 140)
  e.advance(35)
  for (const end of ['F', 'T']) {
    order(e, { kind: 'switch', target: 'L24:' + end, closed: true })
    e.advance(2)
  }
  e.advance(e.scenario.config.duration - e.s.t)
  const report = evaluate(e)
  assert.equal(report.mission?.stars, 2)
  assert.equal(report.mission?.items[2].missed, true)
  assert.equal(mission(e, at)?.dutyRisk?.exposure, 0)
  assert.equal(mission(e, at)?.dutyRisk?.overBudget, undefined)
  const tape = recordShift(e.archive(), new Date().toISOString())
  assert.equal(mission(playShift(tape))?.stars, 2)
  delete tape.trainingVersion
  const restored = playShift(tape)
  const old = evaluate(restored)
  assert.equal(restored.scenario.training.version, 'practice-tier-1')
  assert.ok(restored.scenario.model.generators.every((u) => !u.voltageControl))
  const branch = restored.restore(at)
  assert.equal(order(branch, volt(1.04)).status, 'rejected')
  assert.equal(mission(branch)?.dutyRisk, undefined)
  assert.ok(Episode.reset(settings).scenario.model.generators[0].voltageControl)
  assert.equal(old.mission?.dutyRisk, undefined)
  assert.equal(old.mission?.stars, 3)
  assert.deepEqual(old.scores, report.scores)
})
