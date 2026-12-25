import { Runtime, failure, type Listing, type Store, type RecordData } from '../../engine/runtime'
import { exportLocal, mergeLocal } from '../../engine/portable'
const memory = new Map<string, RecordData & { listing: Listing }>()
const request = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
class BrowserStore implements Store {
  persistent = false
  private db?: IDBDatabase
  async open() {
    try {
      const open = indexedDB.open('tide-training-v1', 1)
      open.onupgradeneeded = () => {
        open.result.createObjectStore('inputs')
        open.result.createObjectStore('catalog')
        open.result.createObjectStore('frames')
      }
      this.db = await request(open)
      this.persistent = true
    } catch {
      this.persistent = false
    }
  }
  async list() {
    const rows: Listing[] = this.db
      ? await request(this.db.transaction('catalog').objectStore('catalog').getAll())
      : [...memory.values()].map((r) => r.listing)
    return rows.sort((a, b) => b.updated.localeCompare(a.updated))
  }
  async read(id: string): Promise<RecordData | undefined> {
    if (!this.db) return memory.get(id)
    const tx = this.db.transaction(['inputs', 'frames'])
    const header = request(tx.objectStore('inputs').get(id))
    const frames = request(
      tx.objectStore('frames').getAll(IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]))
    )
    const meta = await header
    if (!meta) return
    return { archive: { ...meta, frames: await frames }, owner: 'local', reviews: [] }
  }
  async write(l: Listing, r: RecordData, from: number) {
    if (!this.db) {
      memory.set(l.id, { ...r, listing: l })
      return
    }
    const { frames, ...header } = r.archive
    const tx = this.db.transaction(['inputs', 'frames', 'catalog'], 'readwrite')
    const saved = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
    })
    if (!from) tx.objectStore('inputs').add(header, l.id)
    for (let i = from; i < frames.length; i++) tx.objectStore('frames').add(frames[i], [l.id, i])
    tx.objectStore('catalog').put(l, l.id)
    await saved
  }
}
const store = new BrowserStore(),
  ready = store.open()
const engine = new Runtime(
  store,
  (obs) => postMessage({ obs }),
  (error) => postMessage({ error })
)
self.onmessage = async ({ data: { seq, request } }) => {
  try {
    await ready
    // These two operations only exist in the local Worker, never on the teaching service.
    const result =
      request.op === 'backup-local'
        ? await exportLocal(store, request.id!)
        : request.op === 'merge-local'
          ? await mergeLocal(store, request.data)
          : await engine.request({ role: 'local', id: 'local' }, request)
    self.postMessage({ result, seq }, { transfer: result instanceof ArrayBuffer ? [result] : [] })
  } catch (e) {
    postMessage({ seq, ...failure(e) })
  }
}
