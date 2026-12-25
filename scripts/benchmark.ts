// Includes transport, queue, snapshot commit and v-matched WebSocket delivery on loopback.
import { strict as assert } from 'node:assert'
import { cpus, platform, arch, tmpdir } from 'node:os'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { WebSocket } from 'ws'
import type { Live } from '../engine/runtime'
import { canDispatch } from '../engine/authority'
import type { Receipt } from '../engine/commands'

const start = performance.now()
const { app } = await import('../server/app')
const now = () => performance.now()
const ms = (n: number) => Math.round(n * 10) / 10
const loaded = now()
const dir = mkdtempSync(join(tmpdir(), 'tide-perf-'))
const log = console.info
console.info = (s) => console.error(s)
const f = await app(dir)
const endpoint = await f.listen({ host: '127.0.0.1', port: 0 })
const ready = now()
const initial = await fetch(endpoint + '/api/models')
const cookie = initial.headers.getSetCookie()[0].split(';')[0]
await initial.json()
const warm = now()
const samples = 20
async function request<T>(path: string, payload: unknown): Promise<T> {
  const response = await fetch(endpoint + '/api/' + path, {
    method: 'POST',
    headers: { cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const result = (await response.json()) as any
  if (!response.ok) throw Error(result.error)
  return result as T
}
function distribution(input: number[]) {
  const sorted = [...input].sort((a, b) => a - b)
  const q = (v: number) => sorted[Math.ceil(v * input.length) - 1]
  return { p50: ms(q(0.5)), p95: ms(q(0.95)), max: ms(q(1)), samples: input.map(ms) }
}
async function profile(model: string) {
  const t0 = now()
  const course = ['lab', 'county', 'harbor', 'union'].includes(model) ? 'load' : 'peak-' + model
  let o: Live = await request<Live>('episodes', { options: { model, course } })
  const init = ms(now() - t0)
  const device = o.network.edges.find(
    (l) => l.kind === 'line' && canDispatch(o.authority, l.id) && l.positions[0] && !l.positions[1]
  )
  if (!device) throw Error('No switchable open line on ' + model)
  const target = device.id + ':T'
  const edge = (v: Live): Live['network']['edges'][number] => v.network.edges.find((l) => l.id === device.id)!
  const path = 'episodes/' + o.id + '/'
  const ws = new WebSocket(endpoint.replace('http:', 'ws:') + '/api/' + path + 'stream', {
    headers: { cookie },
  })
  function next(predicate: (o: Live) => boolean) {
    return new Promise<{ frame: Live; time: number }>((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('订阅等待超时')), 30000)
      const onUpdate = (raw: Buffer) => {
        const frame = JSON.parse(raw.toString()) as Live
        if (predicate(frame)) {
          clearTimeout(timer)
          ws.off('message', onUpdate)
          resolve({ frame, time: now() })
        }
      }
      ws.on('message', onUpdate)
    })
  }
  try {
    const first = await next((v) => v.version === 0)
    assert.equal(first.frame.id, o.id)
    const latency: number[] = [],
      command: number[] = [],
      solver: number[] = [],
      roundtrip: number[] = []
    for (let i = 0; i < samples; i++) {
      const closed = !(i % 2)

      assert.equal(edge(o).positions[1], !closed)
      const begin = now()
      const sent = await request<{ receipt: Receipt }>(path + 'actions', {
        id: 'perf-' + i,
        version: o.version,
        intent: { kind: 'switch', target, closed },
        ticket: 'BENCH',
        reason: '基准测试',
      })
      assert.equal(sent.receipt.status, 'pending')
      const due = sent.receipt.due!
      const awaiting = next((x) => x.t === due && x.version > sent.receipt.version)
      const advance = now()
      const result = await request<Live>(path + 'advance', { seconds: due - o.t })
      const { frame, time } = await awaiting
      assert.equal(frame.version, result.version)
      assert.equal(frame.receipts[0].status, 'executed')
      assert.equal(frame.receipts[0].command.id, 'perf-' + i)
      assert.equal(edge(frame).positions[1], closed)
      assert.equal(edge(frame).loading, edge(result).loading)
      assert.ok(frame.summary.valid)
      assert.ok(Math.abs(frame.summary.balance!) < 1e-4)
      assert.notEqual(frame.summary.external, o.summary.external)
      o = frame
      command.push(advance - begin)
      latency.push(time - advance)
      roundtrip.push(time - begin)
      solver.push(frame.summary.elapsed)
    }
    const result = {
      model,
      course,
      target,
      buses: o.profile.buses,
      branches: o.branchCount,
      switches: o.switchCount,
      units: o.units.length,
      dc: o.dc.length,
      firstObservationMs: init,
      commandMs: distribution(command),
      advanceToSocketMs: distribution(latency),
      endToEndMs: distribution(roundtrip),
      finalSolveMs: distribution(solver),
    }
    console.error(model, init, result.advanceToSocketMs.p95, result.endToEndMs.p95)
    return result
  } finally {
    ws.terminate()
  }
}
function quota(what: string) {
  try {
    return readFileSync('/sys/fs/cgroup/' + what + '.max', 'utf8').trim()
  } catch {
    return null
  }
}
try {
  const cases = process.argv.slice(2)
  const runs = []
  for (const key of cases.length
    ? cases
    : ['lab', 'county', 'valley', 'harbor', 'isles', 'ridge', 'plains', 'works', 'flex', 'metro', 'union'])
    runs.push(await profile(key))
  const env = {
    os: platform(),
    arch: arch(),
    node: process.version,
    cpu: cpus()[0].model,
    cpuQuota: quota('cpu'),
    memoryBytes: quota('memory'),
  }
  const result = {
    at: new Date().toISOString(),
    env,
    concurrency: 1,
    samples,
    transport: 'Fastify + HTTP + SQLite WAL + WebSocket / loopback',
    method:
      'Alternate the standby line end listed in each run, 2 simulated seconds per action, evening peak exercise, 0–40 s, nearest rank P95',
    startupMs: { import: ms(loaded - start), listen: ms(ready - loaded), firstCatalog: ms(warm - ready) },
    runs,
  }
  console.log(JSON.stringify(result, null, 2))
} finally {
  await f.close()
  console.info = log
}
