import { gzip } from 'node:zlib'
import { promisify } from 'node:util'
import { IntranetSource } from './connector'
import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import websocket from '@fastify/websocket'
import serve from '@fastify/static'
import type { WebSocket } from 'ws'
import { Worker } from 'node:worker_threads'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Actor, Request, ResponseMessage } from '../engine/runtime'
import { RequestError } from '../engine/runtime'
import type { Observation } from '../engine/episode'
const equal = (a: string, b: string) =>
  Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b))
function secret(dir: string, name: string) {
  const path = resolve(dir, name + '.key')
  if (!existsSync(path))
    writeFileSync(path, randomBytes(32).toString('base64url'), { mode: 0o600, flag: 'wx' })
  return readFileSync(path, 'utf8').trim()
}
export async function app(dir = resolve(process.env.GRID_HOME ?? 'var')) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const f = Fastify({ logger: { level: 'warn' }, bodyLimit: 65536 })
  const keys = {
    instructor: process.env.GRID_INSTRUCTOR_KEY || secret(dir, 'instructor'),
    admin: process.env.GRID_ADMIN_KEY || secret(dir, 'admin'),
  }
  await f.register(cookie, { secret: secret(dir, 'sessions') })
  await f.register(websocket, { options: { maxPayload: 1024 } })
  const clients = new Map<WebSocket, string>()
  const worker = new Worker(new URL('./entry.mjs', import.meta.url), {
    workerData: { path: resolve(dir, 'tidal.db') },
  })
  let seq = 0,
    available = true
  const pending = new Map<number, { resolve: (x: unknown) => void; reject: (e: Error) => void }>()
  function call(actor: Actor, request: Request) {
    if (!available || pending.size >= 128) throw new RequestError('仿真服务繁忙或不可用', 503)
    return new Promise<unknown>((resolve, reject) => {
      pending.set(++seq, { resolve, reject })
      worker.postMessage({ seq, actor, request })
    })
  }
  worker.on('message', ({ seq, obs, error, status, result }: ResponseMessage) => {
    if (obs) {
      if (obs.logs.some((l) => l.v === obs.version && l.kind !== 'clock'))
        console.info(
          JSON.stringify({
            episode: obs.id,
            version: obs.version,
            t: obs.t,
            valid: obs.summary.valid,
            solveMs: obs.summary.elapsed,
            classification: obs.summary.error || 'solved',
          })
        )
      for (const [c, id] of clients)
        if (id === obs.id && c.readyState === 1) {
          if (c.bufferedAmount > 2_000_000) c.close(1013)
          else c.send(JSON.stringify(obs))
        }
      return
    }
    if (!seq) {
      f.log.error(error)
      for (const c of clients.keys()) c.close(1011)
      return
    }
    const job = pending.get(seq)
    pending.delete(seq)
    if (error) job?.reject(new RequestError(error, status))
    else job?.resolve(result)
  })
  worker.on('error', (e) => f.log.error({ type: e.name }, 'engine worker failure'))
  worker.on('exit', () => {
    available = false
    for (const job of pending.values()) job.reject(new RequestError('仿真进程退出，请重启服务', 503))
    pending.clear()
    for (const c of clients.keys()) c.close(1011)
  })
  f.addHook('onClose', async () => {
    await worker.terminate()
  })
  const sessions = new WeakMap<object, Actor>()
  const opts = {
    path: '/',
    httpOnly: true,
    sameSite: 'strict' as const,
    signed: true,
    secure: process.env.GRID_SECURE_COOKIE === '1',
    maxAge: 86400 * 30,
  }
  f.addHook('onRequest', async (req, rep) => {
    if (!req.url.startsWith('/api/')) return
    rep.header('cache-control', 'no-store')
    rep.header('x-content-type-options', 'nosniff')
    const origin = req.headers.origin
    if (
      origin &&
      (origin === 'null' || !/^https?:\/\//.test(origin) || new URL(origin).host !== req.headers.host)
    )
      throw new RequestError('仅允许同源请求', 403)
    const raw = req.cookies.tide
    const signed = raw && req.unsignCookie(raw)
    let actor: Actor
    if (signed && signed.valid && signed.value) actor = JSON.parse(signed.value)
    else {
      actor = { id: 'S-' + randomBytes(9).toString('hex'), role: 'learner' }
      rep.setCookie('tide', JSON.stringify(actor), opts)
    }
    sessions.set(req, actor)
  })
  f.setErrorHandler((err, req, rep) => {
    const known = err instanceof RequestError
    const code = known ? err.status : ((err as { statusCode?: number }).statusCode ?? 500)
    rep.code(code).send({ error: known ? err.message : code < 500 ? '请求格式错误' : '服务暂不可用' })
  })
  f.post('/api/login', async (req, rep) => {
    const { role, key } = (req.body ?? {}) as Record<string, string>
    if (
      role !== 'learner' &&
      ((role !== 'instructor' && role !== 'admin') || typeof key !== 'string' || !equal(key, keys[role]))
    )
      throw new RequestError('身份或访问密钥无效', 403)
    // A new session at each privilege boundary leaves no inherited privileged history.
    const actor: Actor = { id: 'S-' + randomBytes(9).toString('hex'), role }
    rep.setCookie('tide', JSON.stringify(actor), opts)
    return actor
  })
  f.get('/api/health', async () => ({
    status: available ? 'ok' : 'unavailable',
    engine: 'NR-1.0',
    intranet: !!process.env.GRID_DATA_URL,
  }))
  f.get('/api/data/status', async (req) => {
    if (sessions.get(req)?.role !== 'admin') throw new RequestError('需要管理员权限', 403)
    if (!process.env.GRID_DATA_URL)
      return { configured: false, message: '未配置只读网关；当前为离线合成教学环境。' }
    try {
      new IntranetSource()
    } catch {
      throw new RequestError('只读网关配置不合法', 422)
    }
    return { configured: true, message: '已配置 HTTPS 只读网关；实际接通、历史映射和调度权限仍须独立校验。' }
  })
  f.get('/api/models', (req) => call(sessions.get(req)!, { op: 'models' }))
  f.post('/api/scenarios/generate', (req) => call(sessions.get(req)!, { op: 'generate', data: req.body }))
  f.get('/api/episodes', (req) => call(sessions.get(req)!, { op: 'list' }))
  f.post('/api/episodes', (req) => call(sessions.get(req)!, { op: 'new', data: req.body }))
  // Large graph data uses one static transfer and versioned numeric updates on demand.
  for (const op of ['topology', 'field'])
    f.get('/api/episodes/:id/' + op, async (req, rep) => {
      const id = (req.params as { id: string }).id
      const result = await call(sessions.get(req)!, { op, id, data: req.query })
      const body = op === 'field' ? Buffer.from(result as ArrayBuffer) : Buffer.from(JSON.stringify(result))
      rep.type(op === 'field' ? 'application/octet-stream' : 'application/json; charset=utf-8')
      if (body.length >= 32768 && /(^|,\s*)gzip\b/.test(req.headers['accept-encoding'] ?? '')) {
        rep.header('Content-Encoding', 'gzip')
        return rep.send(await promisify(gzip)(body, { level: 1 }))
      }
      return rep.send(body)
    })
  for (const op of [
    'observation',
    'events',
    'evaluation',
    'replay',
    'detail',
    'search',
    'truth',
    'actions',
    'advance',
    'pause',
    'resume',
    'finish',
    'preview',
    'branch',
    'inject',
    'review',
  ]) {
    const get = ['observation', 'events', 'evaluation', 'replay', 'detail', 'search', 'truth'].includes(op)
    f.route({
      method: get ? 'GET' : 'POST',
      url: '/api/episodes/:id/' + op,
      handler: (req) =>
        call(sessions.get(req)!, {
          op,
          id: (req.params as { id: string }).id,
          data: get ? req.query : req.body,
        }),
    })
  }
  f.get('/api/episodes/:id/stream', { websocket: true }, (socket, req) => {
    const id = (req.params as { id: string }).id
    socket.on('close', () => clients.delete(socket))
    socket.on('error', () => clients.delete(socket))
    call(sessions.get(req)!, { op: 'observation', id })
      .then((result) => {
        if (socket.readyState !== 1) return
        clients.set(socket, id)
        socket.send(JSON.stringify(result as Observation))
      })
      .catch(() => socket.close(1008))
  })
  const dist = resolve('dist')
  if (existsSync(dist)) await f.register(serve, { root: dist })
  return f
}
