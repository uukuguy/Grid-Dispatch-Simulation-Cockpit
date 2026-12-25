import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
import { SqlStore } from '../server/storage'
import { reproduce } from '../server/reproduce'
const path = resolve(process.env.GRID_HOME ?? 'var', 'tidal.db')
if (!existsSync(path)) throw Error('未找到服务端会话库')
const db = new SqlStore(path, true)
try {
  const id = process.argv[2]
  const list = await db.list()
  const selected = id
    ? list.filter((x) => x.id === id)
    : list.filter((x) => ['finished', 'truncated'].includes(x.phase))
  if (!selected.length) throw Error('未找到匹配的会话。省略 ID 时仅核对已结束的演练。')
  for (const entry of selected) {
    const record = await db.read(entry.id)
    if (!record) throw Error('缺少存档')
    const result = reproduce(record.archive)
    console.log(
      JSON.stringify({
        id: entry.id,
        from: result.from,
        checked: result.checked,
        through: result.ep.s.v,
        elapsed: result.ep.s.t,
      })
    )
  }
} finally {
  db.db.close()
}
