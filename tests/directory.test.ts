import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { DemoSource, decode } from '../engine/source'
import { fixture, version } from '../scripts/region_benchmark'
import { IntranetSource } from '../server/connector'

test('opaque model IDs resolve the ancestor path and a bounded page without loading sibling subtrees', async () => {
  const db = new DatabaseSync(':memory:')
  try {
    const { reader, total } = fixture(db, [2, 3, 4, 5, 7])
    const at = { ...version, offset: 0, limit: 3 }
    const root = reader.read(at)
    assert.equal(root.data.path[0].buses, total)
    assert.equal(root.data.items.length, 2)
    const leaf = reader.read({ ...at, node_id: 'bus-' + (total - 1) })
    assert.deepEqual(
      leaf.data.path.map((p) => p.kind),
      ['national', 'region', 'province', 'city', 'station', 'bus']
    )
    assert.equal(leaf.data.items.length, 0)
    const station = leaf.data.path[4]
    const end = { ...at, node_id: station.id, offset: 6 }
    const last = reader.read(end)
    assert.equal(last.data.items.length, 1)
    assert.equal(last.data.items[0].id, leaf.data.path.at(-1)?.id)
    assert.throws(() => reader.read({ ...end, offset: 8 }))
    assert.throws(() => reader.read({ ...at, limit: 257 }))
    assert.throws(() => reader.read({ ...at, node_id: 'unknown' }))
    assert.throws(() => reader.read({ ...at, version: 'other' }))
    assert.throws(() => decode('query_grid_directory', at, last))
    const swapped = structuredClone(last)
    swapped.data.items[0].parent_id = root.data.path[0].id
    assert.throws(() => decode('query_grid_directory', end, swapped))
    const repeated = structuredClone(root)
    repeated.data.items[1].id = repeated.data.items[0].id
    assert.throws(() => decode('query_grid_directory', at, repeated))
    const partial = structuredClone(root)
    partial.data.items.pop()
    assert.throws(() => decode('query_grid_directory', at, partial))
    // The production transport is a read-only, operator-chosen source.
    const gateway = new IntranetSource('https://test.invalid/', undefined, 100, async (_, options) => {
      const request = JSON.parse(String(options?.body))
      assert.equal(request.operation, 'query_grid_directory')
      return Response.json({ ...reader.read(request.params), request_id: request.request_id })
    })
    assert.deepEqual((await gateway.query('query_grid_directory', end)).data, last.data)
    db.exec("UPDATE grid_directory SET parent_id='missing' WHERE id='station-119'")
    assert.throws(() => reader.read(end), /断开/)
  } finally {
    db.close()
  }
})
test('the directory of a synthetic national snapshot accounts for every bus and resolves a local feeder', async () => {
  const source = new DemoSource()
  const q = { model_id: 'union', version: 'CN-SYN-NATIONAL-2.0', offset: 0, limit: 64 }
  const top = await source.query('query_grid_directory', q)
  assert.equal(top.data.items.length, 8)
  assert.equal(
    top.data.items.reduce((n, p) => p.buses + n, 0),
    50000
  )
  const page = await source.query('query_grid_directory', { ...q, node_id: 'A6-B2D001.1' })
  assert.deepEqual(
    page.data.path.map((n) => n.kind),
    ['national', 'province', 'station', 'feeder', 'bus']
  )
  assert.equal(page.data.path[1].name, '雪原')
})
