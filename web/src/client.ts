import type { Request, ResponseMessage, Live } from '../../engine/runtime'
export const offline = import.meta.env.MODE === 'standalone'
const local = offline ? import('./local.worker?worker&inline').then((m) => new m.default()) : null
let seq = 0
let active = '',
  notify: (data: Live) => void = () => {},
  connection: (up: boolean) => void = () => {}
const wait = new Map<number, { resolve: (result: unknown) => void; reject: (err: Error) => void }>()
local?.then((worker) => {
  worker.onmessage = ({ data }: { data: ResponseMessage }) => {
    if (data.obs) {
      if (active === data.obs.id) notify(data.obs as Live)
      return
    }
    const item = wait.get(data.seq)
    wait.delete(data.seq)
    if (data.error) {
      item?.reject(new Error(data.error))
      if (!item) connection(false)
    } else item?.resolve(data.result)
  }
  worker.onerror = () => {
    for (const job of wait.values()) job.reject(new Error('本地仿真进程异常，请刷新后从存档恢复'))
    wait.clear()
    connection(false)
  }
})
const gets = [
  'models',
  'list',
  'observation',
  'events',
  'evaluation',
  'replay',
  'topology',
  'field',
  'detail',
  'search',
  'truth',
]
export async function call<T>(op: string, id?: string, data?: unknown): Promise<T> {
  if (local) {
    const w = await local
    return new Promise<T>((resolve, reject) => {
      wait.set(++seq, { resolve: (v) => resolve(v as T), reject })
      w.postMessage({ seq, request: { op, id, data } satisfies Request })
    })
  }
  const get = gets.includes(op)
  const url =
    op === 'login' || op === 'models'
      ? op
      : op === 'generate'
        ? 'scenarios/generate'
        : id
          ? 'episodes/' + id + '/' + op
          : 'episodes'
  const query = get && data ? '?' + new URLSearchParams(data as Record<string, string>) : ''
  const response = await fetch(
    '/api/' + url + query,
    get
      ? { cache: 'no-store' }
      : {
          method: 'POST',
          keepalive: op === 'pause',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data ?? {}),
        }
  )
  if (response.ok && op === 'field') return (await response.arrayBuffer()) as T
  const result = await response.json()
  if (!response.ok) throw Error(result.error ?? '服务暂不可用')
  return result as T
}
export function subscribe(id: string, fn: (obs: Live) => void, status: (up: boolean) => void) {
  active = id
  notify = fn
  connection = status
  let ws: WebSocket | undefined,
    stopped = false,
    retry = 0
  function connect() {
    if (stopped) return
    ws = new WebSocket(
      (location.protocol === 'https:' ? 'wss://' : 'ws://') +
        location.host +
        '/api/episodes/' +
        id +
        '/stream'
    )
    ws.onmessage = (ev) => {
      if (!stopped) {
        status(true)
        fn(JSON.parse(ev.data))
      }
    }
    ws.onclose = () => {
      if (!stopped) {
        status(false)
        retry = window.setTimeout(connect, 1500)
      }
    }
  }
  if (!local) connect()
  else status(true)
  return () => {
    stopped = true
    active = ''
    ws?.close()
    clearTimeout(retry)
  }
}
