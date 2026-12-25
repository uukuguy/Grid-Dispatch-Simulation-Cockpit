import test from 'node:test'
import assert from 'node:assert/strict'
import { Episode } from '../engine/episode'
import { CreateSchema } from '../engine/scenario'
import { evaluate } from '../engine/evaluation'
import { exportLocal, mergeLocal, playShift, recordShift, type LocalSave } from '../engine/portable'
import { SqlStore } from '../server/storage'
import { listing } from '../engine/runtime'
import type { Intent } from '../engine/commands'

const now = '2026-12-22T11:32:01.000Z'
function order(e: Episode, intent: Intent) {
  e.command(
    { id: crypto.randomUUID(), version: e.s.v, intent, ticket: '纸票01', reason: '备份复盘校验' },
    'local',
    now
  )
}
function checked(e: Episode) {
  const file = JSON.parse(JSON.stringify(recordShift(e.archive(), now)))
  assert.ok(!('frames' in file) && !('scenario' in file))
  const copy = playShift(file)
  assert.deepEqual(copy.history(), e.history())
  assert.deepEqual(
    copy.frames.map((f) => f.s),
    e.frames.map((f) => f.s)
  )
  if (e.end) assert.deepEqual(evaluate(copy).scores, evaluate(e).scores)
}
test('portable practice restores unissued work, original receipt time, partial steps, alarms and a pending order', () => {
  const e = Episode.reset(CreateSchema.parse({ model: 'lab', course: 'outage' }))
  e.setClock(true, 2)
  e.advance(7)
  e.setClock(false, 5)
  order(e, { kind: 'generator', target: 'G2', mw: 20000 })
  order(e, { kind: 'generator', target: 'G2', mw: 238 })
  e.advance(38)
  order(e, { kind: 'ack', target: 'trip:L24' })
  order(e, { kind: 'switch', target: 'L58:T', closed: true })
  checked(e)
  e.advance(15)
  order(e, { kind: 'switch', target: 'L58:T', closed: false })
  e.finish()
  checked(e)
})
test('tape replay preserves scheduled disturbances, clock limits and author settings', () => {
  const e = Episode.reset(
    CreateSchema.parse({
      model: 'lab',
      course: 'outage',
      program: { append: false, spread: 5, items: [{ type: 'trip', target: 'L24', at: 20, until: 75 }] },
    })
  )
  e.advance(400)
  checked(e)
  const incident = Episode.reset(
    CreateSchema.parse({ model: 'isles', course: 'alert-isles', tier: 'expert', seed: 212 })
  )
  incident.advance(51)
  checked(incident)
})
test('backup imports child after parent, skips duplicates, rejects malformed data and never overwrites', async () => {
  const source = new SqlStore(':memory:')
  const dest = new SqlStore(':memory:')
  const original = Episode.reset(CreateSchema.parse({ model: 'lab', course: 'outage' }))
  original.advance(31)
  const at = original.s.v
  original.advance(21)
  original.finish()
  const child = original.restore(at)
  order(child, { kind: 'generator', target: 'G2', mw: 248 })
  child.advance(22)
  for (const ep of [original, child]) {
    const row = listing({ ep, owner: 'local', reviews: [], saved: 0 })
    await source.write(row, { archive: ep.archive(), owner: 'local', reviews: [] }, 0)
  }
  const backup: LocalSave = JSON.parse(JSON.stringify(await exportLocal(source, child.id)))
  backup.shifts.sort((a, b) => Number(!!b.parent) - Number(!!a.parent))
  const made = await mergeLocal(dest, backup)
  assert.deepEqual(made.added, [original.id, child.id])
  assert.deepEqual(
    (await exportLocal(dest, child.id)).shifts.map((q) => q.id).sort(),
    [child.id, original.id].sort()
  )
  const restored = (await dest.read(child.id))!.archive
  assert.deepEqual(restored.parent, child.parent)
  assert.deepEqual(
    restored.frames.map((f) => f.s),
    JSON.parse(JSON.stringify(child.frames.map((f) => f.s)))
  )
  assert.equal((await mergeLocal(dest, backup)).skipped, 2)
  const malformed = structuredClone(backup)
  malformed.shifts[0].options.mode = 'exam'
  await assert.rejects(mergeLocal(dest, malformed), /备份/)
  await assert.rejects(mergeLocal(dest, { ...backup, shifts: [...backup.shifts, backup.shifts[0]] }), /重复/)
  const other = new SqlStore(':memory:')
  backup.shifts[1].time = 99
  assert.equal((await mergeLocal(other, backup)).failed, 2)
  assert.deepEqual(await other.list(), [])
  source.db.close()
  dest.db.close()
  other.db.close()
})
