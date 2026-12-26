import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Episode } from '../engine/episode'
import { evaluate } from '../engine/evaluation'
import { mission } from '../engine/mission'
import { CreateSchema } from '../engine/scenario'
import { drill } from '../scripts/drill'
import { english } from '../web/src/i18n/english'
import { nextTarget, resultTitle, starCaption, statusFor } from '../web/src/missionStatus'

const start = (model: string, course: string) => Episode.reset(CreateSchema.parse({ model, course }))

test('the first star in each task uses its own requirement and timer', () => {
  for (const [course, model, first] of [
    ['load', 'lab', '跟上晚峰'],
    ['transfer-ridge', 'ridge', '备用就绪'],
    ['agc-metro', 'metro', '投入双机'],
    ['outage', 'lab', '及时响应'],
    ['alert-isles', 'isles', '及时响应'],
  ]) {
    const ep = start(model, course)
    const g = mission(ep)!
    const initial = statusFor(g)
    assert.equal(initial.state, 'active')
    assert.equal(g.items[0].title, first)
    assert.equal(initial.firstDue, undefined)
    assert.equal(initial.reasons.length, 0)
    assert.ok(initial.relevant.length)
    assert.ok(initial.objective)
    assert.doesNotMatch(initial.objective, /爬坡过半/u)
    assert.doesNotMatch(english(initial.objective), /\p{Script=Han}/u)
    assert.equal(initial.confirm, first === '及时响应')
    assert.equal(starCaption(g, initial), initial.confirm ? '首警后 60 秒内确认' : first)
    ep.advance(ep.scenario.events[0].at)
    const atEvent = statusFor(mission(ep)!)
    assert.equal(atEvent.firstDue, initial.confirm ? 60 : undefined)
  }
})

test('ending early or missing the handover cannot be masked by a high score or past success', () => {
  const finished = drill('alert-isles')
  const full = evaluate(finished)
  assert.equal(statusFor(full.mission!).state, 'cleared')
  assert.equal(resultTitle(full.mission!), '已通关')
  assert.ok(full.scores.safety! < 100)
  const beforeEnd = [...finished.frames].reverse().find((f) => f.s.t < finished.s.t)!
  const ep = finished.restore(beforeEnd.s.v)
  assert.equal(statusFor(mission(ep)!).state, 'ready')
  ep.finish()
  const early = evaluate(ep)
  assert.equal(early.mission!.stars, 2)
  assert.equal(statusFor(early.mission!).state, 'incomplete')
  assert.match(resultTitle(early.mission!), /提前结束/)
  assert.equal(early.scores.compliance, 100)
  assert.equal(early.scores.recovery, 100)
  assert.equal(statusFor(mission(finished, beforeEnd.s.v)!).state, 'ready')
})

test('a follow-up and an extra trip have independent evidence and replay cutoffs', () => {
  for (const [id, expert, event] of [
    ['reservoir', false, '后续扰动'],
    ['outage', true, '二次跳闸'],
  ] as const) {
    const course = expert ? drill(id, 'lab', false, 20261224, 'expert') : drill(id)
    const stamp = course.frames.find((f) =>
      expert ? mission(course, f.s.v)?.aftershock : mission(course, f.s.v)?.followUp
    )!
    const replay = course.restore(stamp.s.v)
    replay.advance(90)
    const goal = mission(replay)!
    const s = statusFor(goal)
    assert.ok(s.locked)
    const reason = s.reasons.find((p) => p.text.includes(event))!
    assert.ok(reason.at)
    assert.ok(reason.at.t > stamp.s.t)
    assert.doesNotMatch(english(reason.text), /\p{Script=Han}/u)
    const before = mission(replay, stamp.s.v - 1)!
    const soFar = statusFor(before)
    assert.equal(soFar.reasons.length, 0)
    assert.ok(!before.followUp && !before.aftershock)
    assert.ok(!nextTarget(before, soFar).includes((expert ? goal.aftershock : goal.followUp)!.name))
  }
})

test('a previous clear does not authorize a new click-through without rule evidence', () => {
  const ep = drill('outage', 'lab')
  assert.equal(statusFor(evaluate(ep).mission!).state, 'cleared')
  ep.scenario.rules = []
  const noRules = evaluate(ep).mission!
  const status = statusFor(noRules)
  assert.equal(status.state, 'incomplete')
  assert.equal(noRules.stars, 2)
  assert.ok(status.reasons.some((r) => r.text.includes('缺少教学规则')))
})
