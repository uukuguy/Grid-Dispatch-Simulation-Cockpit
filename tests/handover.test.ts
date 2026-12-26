import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { Episode } from '../engine/episode'
import { evaluate, findings } from '../engine/evaluation'
import { mission } from '../engine/mission'
import { CreateSchema } from '../engine/scenario'

const open = (course = 'outage', model = 'lab') => Episode.reset(CreateSchema.parse({ course, model }))
const view = (ep: Episode, v = ep.s.v) =>
  mission(
    ep,
    v,
    findings(ep, v).find((f) => f.verdict === '不符合')
  )!
const ack = (ep: Episode, target: string) =>
  ep.command({ id: 'ack', version: ep.s.v, intent: { kind: 'ack', target }, reason: '', ticket: '' })

test('the last eligible second remains playable and replay cannot learn a later verdict', () => {
  const ep = open()
  ep.advance(45)
  const alarm = ep.s.v
  const before = view(ep)
  ep.advance(60)
  const deadline = ep.s.v
  assert.equal(view(ep).handover.missedFirst, undefined)
  assert.equal(view(ep).handover.violation, undefined)
  ack(ep, 'trip:L24')
  assert.equal(view(ep).items[0].done, true)
  assert.deepEqual(view(ep, alarm), before)
  assert.equal(view(ep, deadline).items[0].done, false)

  const late = open()
  late.advance(105)
  const onTime = late.s.v
  late.advance(1)
  const missed = view(late)
  assert.equal(missed.handover.missedFirst?.t, 106)
  assert.equal(missed.handover.violation?.id, 'TR-03')
  assert.equal(view(late, onTime).handover.violation, undefined)
  ack(late, 'trip:L24')
  late.finish()
  assert.equal(view(late).handover.early, true)
  assert.deepEqual(view(late), evaluate(late).mission)
  assert.equal(view(late).handover.missedFirst?.t, 106)
  assert.equal(view(late, alarm).handover.early, false)
})

test('incidents distinguish exceeding risk from reaching its limit and keep the first evidence', () => {
  const ep = open('alert-isles', 'isles')
  ep.advance(40)
  ack(ep, 'trip:L107')
  ep.advance(24)
  const allowed = ep.s.v
  assert.equal(view(ep).handover.riskExceeded, undefined)
  ep.advance(1)
  const first = ep.s.v
  ep.advance(200)
  const goal = evaluate(ep).mission!
  assert.deepEqual(goal.handover.riskExceeded, { v: first, t: 65 })
  assert.equal(goal.handover.ordersExceeded, undefined)
  assert.equal(goal.handover.early, false)
  assert.equal(goal.complete, true)
  assert.equal(view(ep, allowed).handover.riskExceeded, undefined)
})

test('a telemetry interruption has a replay point and does not imply an electrical unknown or erase history', () => {
  const ep = open('alert-isles', 'isles')
  ep.advance(40)
  ack(ep, 'trip:L107')
  ep.command({
    id: 'supply',
    version: ep.s.v,
    intent: { kind: 'switch', target: 'L57:T', closed: true },
    reason: '恢复供电',
    ticket: 'S1',
  })
  ep.advance(32)
  const held = ep.s.v
  assert.equal(view(ep).items[1].done, true)
  ep.advance(8)
  assert.equal(view(ep).handover.interrupted?.t, 80)
  assert.equal(view(ep).handover.unknown, undefined)
  assert.equal(view(ep).handover.holding, false)
  assert.equal(view(ep, held).handover.interrupted, undefined)
  ep.advance(200)
  assert.equal(view(ep).stars, 3)
  assert.deepEqual(view(ep), evaluate(ep).mission)
})

test('a rejected order can breach a training rule without consuming an executed order', () => {
  const ep = open()
  ep.advance(45)
  const previous = ep.s.v
  const result = ep.command({
    id: 'locked',
    version: ep.s.v,
    intent: { kind: 'switch', target: 'L24:F', closed: true },
    ticket: 'S1',
    reason: '闭锁测试',
  })
  assert.equal(result.status, 'rejected')
  assert.equal(view(ep).used, 0)
  assert.equal(view(ep).handover.violation?.id, 'TR-04')
  assert.ok(mission(ep, ep.s.v, true)!.items[2].missed)
  assert.equal(view(ep, previous).handover.violation, undefined)
  assert.equal(view(ep).handover.ordersExceeded, undefined)
})

test('the order cap is inclusive and the first overrun is linked to the execution, not the draft', () => {
  const ep = open('alert-isles', 'isles')
  ep.advance(40)
  ack(ep, 'trip:L107')
  const unit = ep.current.m.units.find((u) => u.connected && u.target < u.cap)!
  const cap = view(ep).budget!.orders
  for (let i = 0; i <= cap; i++) {
    const result = ep.command({
      id: 'order-' + i,
      version: ep.s.v,
      intent: { kind: 'generator', target: unit.id, mw: unit.target + (i % 2 ? 0 : 1) },
      ticket: '',
      reason: '测试用令',
    })
    assert.notEqual(result.status, 'rejected')
    ep.advance(3)
    assert.equal(view(ep).used, i + 1)
    if (i < cap) assert.equal(view(ep).handover.ordersExceeded, undefined)
  }
  const { v } = view(ep).handover.ordersExceeded!
  assert.equal(view(ep, v - 1).used, cap)
  assert.equal(view(ep, v).used, cap + 1)
  assert.equal(view(ep).handover.riskExceeded, undefined)
})
