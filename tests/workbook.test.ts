import { english } from '../web/src/i18n/english'
import { specific, statusFor } from '../web/src/missionStatus'
import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { courses, CreateSchema, generate } from '../engine/scenario'
import { lessons } from '../engine/workbook'
import { mission } from '../engine/mission'
import { drill } from '../scripts/drill'
import { Episode } from '../engine/episode'
import { tiers } from '../engine/difficulty'
import { initialStates } from '../engine/model'
import { compileBriefings } from '../scripts/briefings'
import drills from '../data/province-training.json'

test('every province has three specialties, five shared subjects and three combined scenarios', () => {
  assert.equal(courses.length, 102)
  assert.equal(courses.filter((c) => c.kind === '挑战').length, 9)
  assert.equal(courses.filter((c) => c.model !== 'union' && c.models.includes('union')).length, 88)
  assert.equal(new Set(drills.map((d) => d.model)).size, 8)
  for (const { model } of drills) {
    const own = courses.filter((c) => c.model === model)
    const shared = own.filter((c) => c.kind === '共训')
    assert.equal(own.filter((c) => c.kind === '专属').length, 3)
    assert.deepEqual(
      shared.map((c) => c.topic).sort(),
      ['晚峰平衡', '备用接力', '双端复电', '检修转供', 'AGC 联调'].sort()
    )
    const combined = own.filter((c) => c.kind === '进阶')
    assert.equal(combined.length, 3)
    assert.equal(new Set(combined.map((c) => c.tag)).size, 3)
    for (const lesson of own.filter((c) => c.kind !== '挑战')) {
      assert.deepEqual(lesson.models.includes('union'), true)
      for (const privateKey of ['events', 'requirements', 'rubric', 'hint'])
        assert.ok(!(privateKey in lesson))
    }
  }
  assert.equal(new Set(lessons.map((c) => c.id)).size, lessons.length)
})
test('lesson revisions cannot mutate the rubric already attached to a session', () => {
  const options = CreateSchema.parse({ course: 'support-ridge', model: 'ridge' })
  const a = generate(options)
  const b = generate(options)
  assert.notEqual(a.rubric, b.rubric)
  assert.deepEqual(a.rubric, b.rubric)
  assert.equal(a.rubric?.kind, 'support')
  assert.deepEqual(a.events, b.events)
  assert.equal(a.events[0].type, 'derate')
})

test('combined scenarios require a distinct follow-up acknowledgement, even on a replay branch', () => {
  const combined = lessons.filter((c) => c.rubric?.kind === 'regional' && c.rubric.followUp)
  assert.equal(combined.length, 21)
  for (const { events, rubric } of combined) {
    assert.ok(rubric?.kind === 'regional' && rubric.requirements.length >= 3)
    const faults = events.filter((e) => e.type === 'derate' || e.type === 'trip')
    assert.equal(faults.length, 2)
    assert.notEqual(faults[0].target, faults[1].target)
    assert.ok(faults[1].at - faults[0].at >= 100)
  }
  const ep = drill('reservoir')
  const next = ep.frames.find((f) => f.log.some((l) => l.kind === 'disturbance' && l.target === 'G3'))!
  assert.equal(next.s.t, 149)
  const at = next.s.v
  const before = mission(ep, at - 1)!
  assert.equal(before.followUp, undefined)
  assert.equal(before.progress.list.find((p) => p.id === 'follow-ack')?.reading, undefined)
  assert.equal(mission(ep, at)!.followUp?.confirmed, false)
  assert.equal(mission(ep)!.followUp?.confirmed, true)
  assert.equal(mission(ep)!.stars, 3)
  const missed = ep.restore(at)
  assert.equal(
    missed.command({
      id: 'replace',
      version: missed.s.v,
      ticket: '',
      reason: '替代受限出力',
      intent: { kind: 'generator', target: 'G4', mw: ep.grid.initial.output.G4 + 37 },
    }).status,
    'pending'
  )
  missed.advance(151)
  const pending = mission(missed)!
  assert.equal(pending.followUp?.missed, true)
  assert.equal(pending.stars, 2)
  assert.deepEqual(
    pending.progress.list.filter((p) => !p.live).map((p) => p.id),
    ['follow-ack', 'handover']
  )
  assert.deepEqual(mission(ep, at - 1), before)
  assert.equal(mission(ep)!.stars, 3)
})

test('pre-launch stages and star criteria match the in-game mission at the selected scale, snapshot and difficulty', (t) => {
  const book = compileBriefings()
  for (const label of new Set(book.phrases.flat())) {
    const translated = english(label)
    assert.doesNotMatch(translated, /\p{Script=Han}/u, label)
    // Circuit numbers may be spelled out in Chinese. Compare measured limits separately.
    const measures = /\d+(?:\.\d+)?(?= ?(?:MW|%|秒|令|s\b|orders))/g
    assert.deepEqual(translated.match(measures), label.match(measures), label)
  }
  const exhaustive = process.env.ALL_BRIEFINGS === '1'
  const matrix: string[][] = []
  let count = 0
  for (const course of courses)
    for (const model of course.models)
      for (const { id: snapshot } of initialStates)
        for (const tier of tiers) {
          const [rows, stars] = book.choices[[model, snapshot, course.id, tier].join('/')]
          if (exhaustive) matrix.push([model, snapshot, course.id, tier])
          assert.ok(rows.length >= 6)
          assert.equal(stars.length, 3)
          const labels = rows.map((i) => book.phrases[i][0])
          assert.equal(labels.at(-1), 'handover')
          assert.equal(labels.includes('repeat-service'), tier === 'expert')
          assert.ok(labels.some(specific))
          count++
        }
  assert.equal(Object.keys(book.choices).length, count)
  // A full release check launches each combination independently, including
  // the 50,000-bus cases. Keep representative launches in the fast test suite.
  const selected = exhaustive
    ? matrix
    : [
        ['isles', 'evening', 'island', 'standard'],
        ['union', 'night', 'whiteout', 'expert'],
        ['valley', 'peak', 'peak-valley', 'guided'],
        ['ridge', 'night', 'pass', 'standard'],
        ['harbor', 'evening', 'alert-harbor', 'expert'],
        ['metro', 'night', 'agc-metro', 'standard'],
        ['county', 'peak', 'sequence', 'guided'],
      ]
  for (const [model, snapshot, course, tier] of selected) {
    const key = [model, snapshot, course, tier].join('/')
    const ep = Episode.reset(CreateSchema.parse({ model, snapshot, course, tier, seed: 9099 }))
    const m = mission(ep)!
    const [rows, stars] = book.choices[key]
    const status = statusFor(m)
    assert.equal(status.state, 'active', key)
    assert.equal(status.remaining, ep.scenario.config.duration, key)
    assert.equal(status.short, ep.scenario.training!.hold, key)
    assert.equal(status.firstDue, undefined, key)
    assert.ok(status.objective, key)
    assert.doesNotMatch(english(status.objective), /\p{Script=Han}/u, key)
    assert.equal(m.handover.missedRepeat, undefined, key)
    assert.equal(m.handover.missedFollow, undefined, key)
    assert.deepEqual(
      status.relevant.map((p) => p.title),
      rows
        .map((i) => book.phrases[i])
        .filter(([id]) => specific(id))
        .map(([, title]) => title),
      key + ' cockpit targets'
    )
    assert.deepEqual(
      rows.map((i) => book.phrases[i]),
      m.progress.list.map((p) => [p.id, p.title]),
      key + ' stages'
    )
    assert.deepEqual(
      stars.map((i) => book.phrases[i]),
      m.items.map((p) => [p.title, p.description]),
      key + ' stars'
    )
  }
  t.diagnostic(`Checked ${count} previews against ${selected.length} fresh starts at seed 9099`)
})
