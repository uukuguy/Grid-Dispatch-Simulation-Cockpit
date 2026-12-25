import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Episode } from '../engine/episode'
import { generate, CreateSchema } from '../engine/scenario'
import { mission } from '../engine/mission'
import type { Entry, Program } from '../engine/program'
import { reproduce } from '../server/reproduce'
import { watch } from '../engine/watch'
const base = (items: Entry[], extra: Partial<Program> = {}, seed = 527) =>
  CreateSchema.parse({
    model: 'lab',
    course: 'outage',
    seed,
    program: { append: false, spread: 0, items, ...extra },
  })
const trip: Entry = { type: 'trip', target: 'L24', at: 10, until: 42 }
const gap: Entry = { type: 'telemetry', target: 'B3', at: 23, until: 47 }
test('practice program starts clean, never grants stars and applies real events with independent releases', () => {
  const inputs = base([
    trip,
    gap,
    { type: 'lock', target: 'G3', at: 20, until: 32 },
    { type: 'load', target: 'SYSTEM', at: 50, until: 60, value: 1.07 },
  ])
  const ep = Episode.reset(inputs)
  assert.equal(mission(ep), undefined)
  assert.equal(ep.s.t, 0)
  assert.ok(!JSON.stringify(ep.observe()).includes('practice-0'))
  watch(ep)
  assert.equal(ep.s.t, 10)
  assert.ok(ep.s.physical.unavailable.L24)
  ep.advance(13)
  assert.ok(ep.s.physical.locked.G3)
  assert.equal(ep.observe().network.buses.find((b) => b.id === 'B3')?.vm, null)
  ep.advance(19)
  assert.ok(!ep.s.physical.unavailable.L24)
  assert.ok(ep.s.physical.opened['L24:T'] && ep.s.physical.opened['L24:F'])
  assert.ok(!ep.s.physical.locked.G3)
  ep.advance(8)
  assert.equal(ep.s.loadScale, 1.07)
  assert.ok(ep.observe().network.buses.find((b) => b.id === 'B3')?.vm)
  ep.advance(10)
  assert.equal(ep.s.loadScale, 1)
  assert.equal(reproduce(ep.archive()).checked, ep.frames.length)
})
test('overlay keeps the selected script, supports plant caps and couplers, jitter preserves paired duration', () => {
  const extra: Entry[] = [
    { type: 'derate', target: 'G2', value: 0.67, at: 37, until: 88 },
    { type: 'open', target: 'C45', at: 103 },
  ]
  const opts = base(extra, { append: true, spread: 15 })
  const sc = generate(opts)
  const times = sc.events.filter((e) => e.target === 'G2').map((e) => e.at)
  assert.equal(times[1] - times[0], 51)
  assert.deepEqual(sc.events, generate(opts).events)
  assert.ok(sc.events.some((e) => e.target === 'L24' && e.at === 45))
  const ep = new Episode(sc)
  ep.advance(times[0])
  assert.equal(ep.s.physical.units.G2.cap, ep.grid.model.generators.find((g) => g.id === 'G2')!.max * 0.67)
  ep.advance(130 - ep.s.t)
  assert.ok(ep.s.physical.opened.C45)
  assert.equal(ep.s.physical.units.G2.cap, ep.grid.model.generators.find((g) => g.id === 'G2')!.max)
})
test('programs cannot alter exams, instructor scripts, other districts, unknown devices or invalid intervals', () => {
  const opts = base([trip])
  assert.throws(() => generate({ ...opts, mode: 'exam' }), /自主编排/)
  assert.throws(() => generate({ ...opts, tier: 'expert' }), /自主编排/)
  assert.throws(() => generate(opts, { events: [] }), /自主编排/)
  assert.throws(() => generate(base([trip], { append: true })), /重复/)
  assert.throws(() => generate(base([trip, { ...trip, at: 40 }])), /重叠/)
  assert.throws(() => generate(base([gap, { ...gap, at: 52, until: 80 }], { spread: 8 })), /重叠/)
  assert.throws(() => generate(base([{ ...gap, until: 5 }])), /晚于/)
  assert.throws(() => generate(base([{ ...trip, target: 'B13' }])), /不匹配/)
  assert.throws(() => generate(base([{ ...trip, at: 500, until: 700 }])), /本班/)
  assert.throws(() => generate({ ...opts, model: 'union', course: 'peak-plains' }), /范围/)
  assert.throws(() => base([]))
})
