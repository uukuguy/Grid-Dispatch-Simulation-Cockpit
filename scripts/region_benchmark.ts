/** Query one page at a time from a populated SQLite directory. No AC solve. */
import { DatabaseSync } from 'node:sqlite'
import { strict as assert } from 'node:assert'
import { pathToFileURL } from 'node:url'
import { IndexedDirectory } from '../server/directory'
import { draw } from '../engine/model'
import type { DirectoryNode } from '../engine/directory'
export const version = { model_id: 'synthetic-national', version: 'hierarchy-1' }
export function fixture(db: DatabaseSync, counts = [6, 6, 12, 40, 64]) {
  const kinds: DirectoryNode['kind'][] = ['national', 'region', 'province', 'city', 'station', 'bus']
  const levels = ['全网', '经营区', '区域电网', '片区', '厂站', '母线']
  assert.equal(counts.length, kinds.length - 1)
  assert.ok(counts.every((v) => Number.isInteger(v) && v > 0))
  db.exec(`CREATE TABLE grid_directory(
    model_id TEXT NOT NULL,version TEXT NOT NULL,id TEXT NOT NULL,name TEXT NOT NULL,
    kind TEXT NOT NULL,parent_id TEXT,ordinal INTEGER NOT NULL,children INTEGER NOT NULL,buses INTEGER NOT NULL,
    PRIMARY KEY(model_id,version,id)
  ) STRICT, WITHOUT ROWID;`)
  const sizes = [1]
  for (const size of counts) sizes.push(size * sizes.at(-1)!)
  const total = sizes.at(-1)!
  const insert = db.prepare('INSERT INTO grid_directory VALUES(?,?,?,?,?,?,?,?,?)')
  db.exec('BEGIN')
  for (const [depth, n] of sizes.entries()) {
    const kind = kinds[depth]
    const children = counts[depth] ?? 0
    const buses = total / n
    const siblings = counts[depth - 1] ?? 1
    for (let i = 0; i < n; i++) {
      const parent = depth ? kinds[depth - 1] + '-' + Math.floor(i / siblings) : null
      insert.run(
        version.model_id,
        version.version,
        kind + '-' + i,
        levels[depth] + (i + 1),
        kind,
        parent,
        i % siblings,
        children,
        buses
      )
    }
  }
  db.exec('CREATE UNIQUE INDEX by_parent ON grid_directory(model_id,version,parent_id,ordinal);COMMIT;')
  return {
    sizes,
    total,
    levels: Object.fromEntries(kinds.map((k, i) => [k, sizes[i]])),
    reader: new IndexedDirectory(db, {
      source: '合成层级样本',
      sourceVersion: 'index-1',
      quality: 'synthetic',
    }),
  }
}
function run() {
  const started = performance.now()
  const db = new DatabaseSync(':memory:')
  const { total, levels, reader } = fixture(db)
  const buildSeconds = (performance.now() - started) / 1000
  const random = { state: 20261224 }
  const samples = 1000
  const limit = 32
  function measure(step: (i: number) => number) {
    const values: number[] = []
    let maxNodes = 0
    for (let n = -50; n < samples; n++) {
      const index = Math.floor(draw(random) * total)
      const start = performance.now()
      const nodes = step(index)
      const duration = performance.now() - start
      if (n >= 0) {
        values.push(duration)
        maxNodes = Math.max(maxNodes, nodes)
      }
    }
    values.sort((a, b) => a - b)
    const q = (p: number) => +values[Math.ceil(values.length * p) - 1].toFixed(4)
    return { samples, maxNodes, p50Ms: q(0.5), p95Ms: q(0.95), p99Ms: q(0.99) }
  }
  const root = reader.read({ ...version, offset: 0, limit })
  assert.equal(root.data.path[0].buses, total)
  const locate = measure((i) => {
    const { data } = reader.read({ ...version, node_id: 'bus-' + i, offset: 0, limit })
    assert.equal(data.path.length, 6)
    assert.equal(data.path[4].id, 'station-' + Math.floor(i / 64))
    return data.path.length + data.items.length
  })
  const page = measure((i) => {
    const { data } = reader.read({
      ...version,
      node_id: 'station-' + Math.floor(i / 64),
      offset: Math.floor((i % 64) / limit) * limit,
      limit,
    })
    assert.equal(data.items.length, limit)
    assert.equal(data.items[i % limit].id, 'bus-' + i)
    return data.path.length + data.items.length
  })
  const bytes = Number(
    db.prepare('SELECT page_count * page_size AS bytes FROM pragma_page_count(), pragma_page_size()').get()!
      .bytes
  )
  const rows = db.prepare('SELECT count(*) as n FROM grid_directory').get()!.n
  db.close()
  console.log(
    JSON.stringify(
      {
        purpose: '合成分层目录，内存 SQLite，含结构校验。不含潮流、传输或渲染。',
        node: process.version,
        levels,
        rows,
        bytes,
        limit,
        buildSeconds: +buildSeconds.toFixed(3),
        warmup: 50,
        locate,
        page,
      },
      null,
      2
    )
  )
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) run()
