import type { Request, ResponseMessage, Live } from '../../engine/runtime'
// Both personal trials run the solver locally. The CDN build can cache the worker
// independently, while a file:// page must carry its own inline worker.
export const hosted = import.meta.env.MODE === 'vercel'
export const offline = hosted || import.meta.env.MODE === 'standalone'
const launch = hosted
  ? import('./local.worker?worker').then((m) => new m.default())
  : offline
    ? import('./local.worker?worker&inline').then((m) => new m.default())
    : null
let seq = 0
let active = '',
  notify: (data: Live) => void = () => {},
  connection: (up: boolean) => void = () => {}
const wait = new Map<number, { resolve: (result: unknown) => void; reject: (err: Error) => void }>()
// A CDN failure may beat React's first request. Remember it so no call can
// wait indefinitely on a worker whose script never arrived.
let failure: Error | undefined
const local = launch
  ?.then((worker) => {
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
      failure = new Error(
        hosted ? '仿真引擎加载或运行失败，请检查网络后重新连接' : '本地仿真进程异常，请刷新后从存档恢复'
      )
      for (const job of wait.values()) job.reject(failure)
      wait.clear()
      connection(false)
    }
    return worker
  })
  .catch(() => {
    failure = new Error('无法启动本地仿真引擎，请检查浏览器是否允许 Web Worker')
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
    if (!w || failure) throw failure ?? new Error('仿真引擎未就绪')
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
