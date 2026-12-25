import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Episode } from '../engine/episode'
import { CreateSchema } from '../engine/scenario'
import { evaluate } from '../engine/evaluation'
import { reproduce } from '../server/reproduce'
import type { Intent } from '../engine/commands'

function order(e: Episode, intent: Intent) {
  return e.command(
    { version: e.s.v, id: crypto.randomUUID(), ticket: 'TRAIN', reason: '切换校核', intent },
    '值班员'
  )
}
function saved(e: Episode) {
  return JSON.parse(JSON.stringify(e.archive()))
}

test('fork before a teacher schedules an event inherits it exactly once, without exposing the schedule', () => {
  const e = Episode.reset(CreateSchema.parse({ model: 'lab' }))
  e.advance(2)
  const before = e.s.v
  e.inject({ at: 38, type: 'trip', target: 'L13' })
  const after = e.s.v
  e.advance(13)
  e.inject({ at: 24, type: 'trip', target: 'L24' })
  assert.equal(JSON.stringify(e.observe()).includes('scheduled'), false)
  e.advance(25)
  const original = e.s.v
  const branches = [e.restore(before), e.restore(after), e.restore(before).restore(0)]
  for (const branch of branches) {
    assert.deepEqual(
      branch.s.injected.map((d) => d.at),
      [24, 38]
    )
    assert.equal(JSON.stringify(branch.observe()).includes('scheduled'), false)
    branch.advance(40 - branch.s.t)
    const events = branch.history().filter((l) => l.kind === 'disturbance')
    assert.deepEqual(
      events.map((l) => [l.t, l.target]),
      [
        [24, 'L24'],
        [38, 'L13'],
      ]
    )
    branch.finish()
    const fresh = reproduce(saved(branch))
    assert.deepEqual(fresh.ep.s.physical, branch.s.physical)
    assert.equal(fresh.from, branch.parent!.version + 1)
  }
  assert.equal(e.s.v, original)
  assert.equal(e.s.injected.length, 0)
})

test('re-execution reproduces clock, rejection, delayed and immediate commands, private inputs and cancellations', () => {
  const e = Episode.reset(CreateSchema.parse({ model: 'lab' }))
  e.setClock(true, 2)
  e.advance(3)
  e.setClock(false, 5)
  e.inject({ type: 'trip', target: 'L24', at: 9 })
  order(e, { kind: 'generator', target: 'G2', mw: 10000 })
  order(e, { kind: 'generator', target: 'G2', mw: 245 })
  e.advance(8)
  order(e, { kind: 'ack', target: 'trip:L24' })
  order(e, { kind: 'switch', target: 'L58:T', closed: true })
  e.advance(10)
  order(e, { kind: 'generator', target: 'G2', mw: 231 })
  e.finish()
  const a = saved(e)
  const fresh = reproduce(a)
  assert.deepEqual(evaluate(fresh.ep).scores, evaluate(e).scores)
  assert.equal(fresh.checked, e.frames.length)
  a.frames[1].m.summary.external += 0.5
  assert.throws(() => reproduce(a), /不一致 · v1/)
})
test('re-execution includes duration expiry and a branch made within a simultaneous event', () => {
  const e = Episode.reset(CreateSchema.parse({ model: 'lab' }))
  e.advance(500)
  assert.equal(e.s.phase, 'truncated')
  assert.equal(reproduce(saved(e)).checked, e.frames.length)
  const event = e.frames.find((f) => f.log.some((l) => l.kind === 'disturbance'))!
  const b = e.restore(event.s.v)
  b.advance(5)
  assert.equal(reproduce(saved(b)).ep.s.t, b.s.t)
})
