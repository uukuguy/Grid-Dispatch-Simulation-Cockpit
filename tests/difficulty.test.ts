import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Episode } from '../engine/episode'
import { generate, CreateSchema } from '../engine/scenario'
import { secondBlock, type Tier } from '../engine/difficulty'
import { mission } from '../engine/mission'
import { reproduce } from '../server/reproduce'
import { drill } from '../scripts/drill'
import { watch } from '../engine/watch'

const make = (tier: Tier, seed = 20261224) =>
  generate(CreateSchema.parse({ course: 'outage', model: 'lab', tier, seed }))
test('practice tiers change the queue, control budget, hold time and takeover speed without altering exams', () => {
  const easy = make('guided'),
    old = make('standard'),
    hard = make('expert')
  assert.equal(easy.training.hold, 15)
  assert.equal(old.training.hold, 30)
  assert.equal(hard.training.hold, 40)
  assert.equal(easy.config.speed, 1)
  assert.deepEqual(old.events, easy.events)
  assert.equal(hard.events.length, old.events.length + 4)
  assert.deepEqual(hard.events, make('expert').events)
  assert.notDeepEqual(hard.events, make('expert', 9099).events)
  assert.equal(hard.training.orders, 8)
  assert.throws(() => generate({ ...old.opts, mode: 'exam', tier: 'expert' }), /预设练习/)
  assert.throws(() => generate(easy.opts, { events: [] }), /预设练习/)
  const preset = (t: Tier) => generate(CreateSchema.parse({ tier: t, course: 'alert-isles', model: 'isles' }))
  const practice = preset('guided')
  assert.equal(practice.training.riskSeconds, 48)
  assert.equal(practice.events.length, 1)
  assert.equal(preset('standard').training.riskSeconds, 24)
  assert.equal(preset('expert').training.orders, 5)
})
test('a repeat disturbance is hidden until triggered, persists through a repair, and cannot be ignored', () => {
  const sc = make('expert')
  const trip = sc.events.find((d) => d.block === secondBlock && d.type === 'trip')!
  const repair = sc.events.find((d) => d.block === secondBlock && d.type === 'repair')!
  const ep = new Episode(sc)
  ep.advance(trip.at - 1)
  const before = ep.s.v
  assert.equal(mission(ep)?.aftershock, undefined)
  assert.doesNotMatch(JSON.stringify(mission(ep)), new RegExp(trip.target + '|' + secondBlock))
  watch(ep)
  assert.equal(ep.s.t, trip.at)
  assert.equal(mission(ep)?.aftershock?.id, trip.target)
  assert.ok(ep.s.physical.unavailable[trip.target])
  assert.ok(Object.values(ep.s.physical.missing).some(Boolean))
  ep.advance(repair.at - ep.s.t)
  assert.ok(!ep.s.physical.unavailable[trip.target])
  assert.ok(mission(ep)?.aftershock?.missed)
  assert.ok(!mission(ep)?.aftershock?.inService)
  assert.ok(ep.s.physical.opened[trip.target + ':F'] && ep.s.physical.opened[trip.target + ':T'])
  assert.equal(mission(ep, before)?.aftershock, undefined)
  assert.equal(reproduce(ep.archive()).checked, ep.frames.length)
})
test('the extra outage must not strand an online unit behind the other fault', () => {
  const episode = drill('restore-valley', 'valley', false, 20261224, 'expert')
  assert.equal(episode.scenario.events.find((e) => e.block === secondBlock)?.target, 'L34')
  const m = mission(episode)!
  assert.ok(m.aftershock?.inService && m.aftershock.confirmed)
  assert.equal(m.stars, 3)
  assert.equal(m.used, 4)
  assert.ok(m.progress.list.every((p) => p.live && p.anchor))
})
test('success at standard difficulty cannot be replayed as an expert score', () => {
  const standard = drill('outage', 'lab')
  assert.equal(mission(standard)?.stars, 3)
  const clone = new Episode(make('expert'))
  const send = (cmd: import('../engine/commands').Command, at: number) => {
    if (at > clone.s.t) clone.advance(at - clone.s.t)
    clone.command({ ...cmd, version: clone.s.v })
  }
  const seen = new Set<string>()
  for (const f of standard.frames)
    for (const log of f.log) {
      const r = log.receipt
      if (!r || seen.has(r.command.id)) continue
      seen.add(r.command.id)
      send(r.command, r.at)
    }
  clone.advance(clone.scenario.config.duration - clone.s.t)
  assert.ok(mission(clone)!.stars < 3)
  assert.equal(mission(clone)?.aftershock?.inService, false)
})
