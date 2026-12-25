import { DatabaseSync } from 'node:sqlite'
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import type { Listing, RecordData, Store } from '../engine/runtime'
import type { Frame } from '../engine/episode'

const pack = (x: unknown) => deflateRawSync(JSON.stringify(x), { level: 2 })
const unpack = (blob: unknown) => JSON.parse(inflateRawSync(blob as Uint8Array).toString())
export class SqlStore implements Store {
  readonly persistent = true
  readonly db: DatabaseSync
  constructor(path: string, readOnly = false) {
    this.db = new DatabaseSync(path, { readOnly })
    if (readOnly) return
    this.db.exec(`PRAGMA journal_mode=WAL;PRAGMA busy_timeout=5000;PRAGMA foreign_keys=ON;
   CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY,owner TEXT NOT NULL,updated TEXT NOT NULL,listing TEXT NOT NULL,inputs BLOB NOT NULL,reviews TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS frames (episode TEXT REFERENCES sessions(id),version INTEGER NOT NULL,t INTEGER NOT NULL,body BLOB NOT NULL, PRIMARY KEY(episode,version));
   CREATE INDEX IF NOT EXISTS idx_owner ON sessions(owner,updated);
   `)
  }
  async list(owner?: string) {
    const q = owner
      ? this.db.prepare('SELECT listing FROM sessions WHERE owner=? ORDER BY updated DESC').all(owner)
      : this.db.prepare('SELECT listing FROM sessions ORDER BY updated DESC').all()
    return q.map((r) => JSON.parse(String(r.listing)) as Listing)
  }
  async read(id: string): Promise<RecordData | undefined> {
    const row = this.db.prepare('SELECT * FROM sessions WHERE id=?').get(id)
    if (!row) return
    const frames = this.db
      .prepare('SELECT body FROM frames WHERE episode=? ORDER BY version')
      .all(id)
      .map((r) => unpack(r.body) as Frame)
    if (frames.length !== JSON.parse(String(row.listing)).version + 1 || !frames.every((f, i) => f.s.v === i))
      throw Error('会话快照不完整，需人工复核')
    return {
      owner: String(row.owner),
      archive: { ...unpack(row.inputs), frames },
      reviews: JSON.parse(String(row.reviews)),
    }
  }
  async write(l: Listing, r: RecordData, from: number) {
    const { frames, ...inputs } = r.archive
    this.db.exec('BEGIN IMMEDIATE')
    try {
      if (!from)
        this.db
          .prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?)')
          .run(l.id, l.owner, l.updated, JSON.stringify(l), pack(inputs), JSON.stringify(r.reviews))
      else
        this.db
          .prepare('UPDATE sessions SET updated=?,listing=?,reviews=? WHERE id=?')
          .run(l.updated, JSON.stringify(l), JSON.stringify(r.reviews), l.id)
      const stmt = this.db.prepare('INSERT INTO frames VALUES(?,?,?,?)')
      for (let i = from; i < frames.length; i++) {
        const f = frames[i]
        stmt.run(l.id, i, f.s.t, pack(f))
      }
      this.db.exec('COMMIT')
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    }
  }
}
