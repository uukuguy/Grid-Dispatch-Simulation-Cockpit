import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Episode } from '../engine/episode'
import { generate, CreateSchema, type Director } from '../engine/scenario'
import { evaluate } from '../engine/evaluation'
import type { Intent } from '../engine/commands'
function start(course = 'outage', d: Director = {}) {
  return new Episode(generate(CreateSchema.parse({ model: 'lab', course }), d))
}
function cmd(ep: Episode, intent: Intent, id: string = crypto.randomUUID()) {
  return { version: ep.s.v, id, intent, ticket: '', reason: '' }
}
const close = (target: string): Intent => ({ kind: 'switch', target, closed: true })
const set = (mw: number): Intent => ({ kind: 'generator', target: 'G2', mw })
test('wait drives time, load, weather and overload. Renewed AC results match each command version', () => {
  const e = start(),
    initial = e.observe()
  assert.equal(initial.alarms.length, 0)
  e.advance(45)
  const o = e.observe()
  assert.notEqual(o.weather.temp, initial.weather.temp)
  assert.ok(o.summary.peak! > 110 && o.summary.demand > initial.summary.demand)
  assert.equal(o.network.edges.find((l) => l.id === 'L24')?.unavailable, true)
  const a = e.command(cmd(e, close('L24:F')))
  assert.equal(a.status, 'rejected')
  const b = e.command(cmd(e, close('L58:T')))
  assert.equal(b.status, 'pending')
  e.advance(2)
  const end = e.receipts.get(b.command.id)!
  assert.equal(end.effective, 47)
  assert.equal(e.getFrame(end.version).m.network.edges.find((l) => l.id === 'L58')?.positions[1], true)
  assert.ok(e.current.m.summary.peak! < o.summary.peak!)
})
test('acknowledgements return an immediate executed receipt even on first delivery', () => {
  const e = start()
  e.advance(45)
  const c = cmd(e, { kind: 'ack', target: 'trip:L24' })
  const result = e.command(c)
  assert.equal(result.status, 'executed')
  assert.equal(result.effective, 45)
  assert.equal(result.due, 45)
  assert.match(result.message, /已确认/)
  assert.deepEqual(e.command(c), result)
  assert.equal(e.s.pending.length, 0)
})
test('optimistic lock, idempotency and target exclusion', () => {
  const e = start(),
    c = cmd(e, set(300))
  const a = e.command(c)
  assert.deepEqual(e.command(c), a)
  assert.equal(e.s.pending.length, 1)
  assert.equal(e.command({ ...c, id: 'different' }).status, 'rejected')
  assert.throws(() => e.command({ ...c, intent: set(302) }))
  assert.match(e.command(cmd(e, set(310))).message, /待执行/)
  e.advance(3)
  assert.equal(e.command(c).status, 'executed')
  assert.equal(e.s.physical.units.G2.p, 268)
  e.advance(6)
  assert.equal(e.s.physical.units.G2.p, 280)
  assert.ok(e.current.m.summary.external! < e.frames[0].m.summary.external!)
})
test('same-time fault precedes the due breaker command, execution is rechecked', () => {
  const e = start('outage', { events: [{ type: 'trip', at: 2, target: 'L58' }] })
  const a = e.command(cmd(e, close('L58:T')))
  e.advance(2)
  assert.equal(e.receipts.get(a.command.id)?.status, 'failed')
  assert.ok(e.s.physical.opened['L58:T'])
  assert.ok(e.s.physical.unavailable.L58)
})
test('AGC redistributes shortfall and reports saturation', () => {
  const e = start()
  const intent = {
    kind: 'agc' as const,
    target: 'AGC' as const,
    enabled: true,
    mw: 590,
    weights: { G1: 9, G2: 1 },
  }
  e.command(cmd(e, intent))
  e.advance(2)
  assert.equal(e.s.physical.units.G1.target, 270)
  assert.equal(e.s.physical.units.G2.target, 320)
  assert.ok(e.s.physical.units.G1.p < 270)
  assert.equal(e.command(cmd(e, set(110))).status, 'rejected')
  e.advance(30)
  assert.equal(e.s.physical.units.G2.p, 320)
  e.command(cmd(e, { ...intent, mw: 800 }))
  e.advance(2)
  assert.equal(e.s.agc.shortfall, 170)
})
test('ENS is integrated over known intervals; acknowledging never repairs a line', () => {
  const e = start('section')
  e.advance(45)
  const m = e.current.m.summary
  assert.ok(m.unserved > 180)
  e.command(cmd(e, { kind: 'ack', target: 'trip:L65' }))
  assert.ok(e.s.physical.unavailable.L65)
  e.advance(5)
  assert.ok(Math.abs(evaluate(e).metrics.ens! - (m.unserved * 5) / 3600) < 1e-8)
  e.command(cmd(e, close('C45')))
  e.advance(3)
  assert.equal(e.current.m.summary.unserved, 0)
})
test('switch sequence, separate intermediate states and rule evidence', () => {
  const e = start('sequence')
  e.advance(50)
  e.command(cmd(e, close('L24:T')))
  e.advance(2)
  assert.equal(e.s.physical.opened['L24:F'], true)
  e.command(cmd(e, close('L24:F')))
  e.advance(2)
  e.finish()
  const a = evaluate(e)
  assert.ok(a.conditions.some((f) => f.rule.id === 'TR-02' && f.verdict === '不符合' && f.v > 0 && f.command))
  assert.equal(a.conditions.find((f) => f.rule.id === 'TR-05')?.verdict, '无法判定')
  assert.ok(a.scores.compliance! < 100)
})
test('no rules gives no compliance result, longer violations cost more', () => {
  const a = start('outage', { rules: [] }),
    b = start('outage')
  a.advance(50)
  b.advance(100)
  assert.equal(evaluate(a).scores.compliance, null)
  assert.ok(evaluate(a).scores.safety! > evaluate(b).scores.safety!)
})
test('weather event block fixed across steps; episodes, replay and branches are independent', () => {
  const a = start('storm'),
    b = start('storm', { step: 3 })
  assert.deepEqual(a.scenario.events, b.scenario.events)
  assert.equal(a.scenario.events.filter((e) => e.type === 'trip').length, 2)
  assert.equal(a.scenario.events[0].at, a.scenario.events[1].at)
  a.advance(15)
  const branch = a.restore(a.s.v)
  branch.command(cmd(branch, set(305)))
  branch.advance(14)
  assert.equal(a.s.t, 15)
  assert.equal(b.s.t, 0)
  assert.equal(a.s.physical.units.G2.p, 268)
  assert.deepEqual(a.scenario.events, branch.scenario.events)
  const restored = new Episode(a.scenario, a.id, a.frames)
  assert.deepEqual(restored.observe(), a.observe())
  assert.equal(restored.result.external, a.result.external)
})
test('exam is isolated, with delayed meters and no preview or future events', () => {
  const e = new Episode(generate(CreateSchema.parse({ model: 'lab', mode: 'exam' }), { latency: 5 }))
  e.advance(45)
  assert.ok(!JSON.stringify(e.observe()).includes('保护退出'))
  assert.equal(e.observe().measuredAt, 40)
  assert.throws(() => e.preview(set(250)))
  assert.throws(() => e.restore(0))
  assert.throws(() => e.setClock(false))
  assert.throws(() => e.setClock(true, 30))
  e.advance(5)
  assert.ok(e.observe().alarms.some((a) => a.id === 'trip:L24'))
})
test('branch from the exact protection event finishes the in-progress boundary only once', () => {
  const e = start()
  e.advance(45)
  const frame = e.frames.find((f) => f.log.some((l) => l.kind === 'disturbance'))!
  const b = e.restore(frame.s.v)
  assert.ok(frame.s.interval)
  assert.equal(b.result.external, e.result.external)
  b.advance(5)
  assert.equal(b.s.t, 50)
  assert.equal(b.history().filter((l) => l.kind === 'disturbance').length, 1)
})
