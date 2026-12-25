import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { courses, CreateSchema, generate } from '../engine/scenario'
import { lessons } from '../engine/workbook'
import drills from '../data/province-training.json'

test('each province has three specialties and the same five locally parameterized subjects', () => {
  assert.equal(new Set(drills.map((d) => d.model)).size, 8)
  for (const { model } of drills) {
    const own = courses.filter((c) => c.model === model)
    const shared = own.filter((c) => c.kind === '共训')
    assert.equal(own.filter((c) => c.kind === '专属').length, 3)
    assert.deepEqual(
      shared.map((c) => c.topic).sort(),
      ['晚峰平衡', '备用接力', '双端复电', '检修转供', 'AGC 联调'].sort()
    )
    for (const lesson of [...shared, ...own.filter((c) => c.kind === '专属')]) {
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
