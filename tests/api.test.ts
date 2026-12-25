import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { app } from '../server/app'
import type { Live } from '../engine/runtime'
import type { Report } from '../engine/evaluation'

test('HTTP, WS, review permissions, restart and immutable exam branch', async (t) => {
  const dir = mkdtempSync('/tmp/tide-api-')
  let f = await app(dir)
  t.after(async () => {
    await f.close()
  })
  await f.ready()
  const get = async (url: string, cookie: string) => f.inject({ url: '/api/' + url, headers: { cookie } })
  const post = async (url: string, cookie: string, payload: Record<string, unknown> = {}) =>
    f.inject({ method: 'POST', url: '/api/' + url, headers: { cookie }, payload })
  const init = await get('models', ''),
    alice = 'tide=' + init.cookies[0].value
  const bob = 'tide=' + (await get('models', '')).cookies[0].value
  const signIn = async () =>
    'tide=' +
    (
      await post('login', '', {
        role: 'instructor',
        key: readFileSync(resolve(dir, 'instructor.key'), 'utf8'),
      })
    ).cookies.find((c) => c.name === 'tide')!.value
  let teacher = await signIn()
  const opts = {
    options: { model: 'lab', mode: 'exam' },
    director: {
      examinee: init.json().actor.id,
      allowPause: true,
      events: [{ at: 60, type: 'trip', target: 'L13', block: 'PRIVATE_SENTINEL' }],
    },
  }
  assert.equal((await post('episodes', alice, opts)).statusCode, 403)
  const created = await post('episodes', teacher, opts)
  assert.equal(created.statusCode, 200, created.body.slice(0, 180))
  const e = created.json<Live>()
  const base = 'episodes/' + e.id + '/'
  const obs = await get(base + 'observation', alice)
  assert.equal(obs.statusCode, 200)
  assert.ok(!/PRIVATE_SENTINEL|fault|streams|events|hint|20261224|seed/.test(obs.body))
  assert.equal((await get(base + 'observation', bob)).statusCode, 403)
  assert.equal((await get(base + 'truth', alice)).statusCode, 403)
  for (const sub of ['topology', 'field?v=0']) {
    assert.equal((await get(base + sub, bob)).statusCode, 403)
    const packet = await get(base + sub, alice)
    assert.equal(packet.statusCode, 200)
    assert.doesNotMatch(packet.body, /PRIVATE_SENTINEL|events|streams|seed/)
    if (sub === 'topology') assert.equal(packet.json().buses.length, 9)
    else assert.equal(packet.rawPayload.readFloatLE(4 * 4), 9)
  }
  assert.equal((await get(base + 'field?v=1', alice)).statusCode, 409)
  assert.match((await get(base + 'truth', teacher)).body, /PRIVATE_SENTINEL/)
  for (const [k, op] of Object.entries({
    advance: { seconds: 30 },
    watch: { version: 0 },
    'source-round': { version: 0, scope: 'lab', level: 1 },
    'source-view': {},
    'source-answer': {},
    branch: { v: 0 },
    inject: { at: 1, type: 'trip', target: 'L12' },
    preview: { kind: 'generator', target: 'G1', mw: 80 },
    study: { version: 0, steps: [{ kind: 'generator', target: 'G1', mw: 80 }] },
  })) {
    assert.equal((await post(base + k, alice, op)).statusCode, 403, k)
  }
  assert.equal((await get(base + 'evaluation', alice)).statusCode, 403)
  const ws = await f.injectWS('/api/' + base + 'stream', { headers: { cookie: alice } })
  const update = new Promise<string>((resolve) =>
    ws.on('message', (data) => {
      const text = String(data)
      assert.doesNotMatch(text, /PRIVATE_SENTINEL/)
      if (JSON.parse(text).t === 60) resolve(text)
    })
  )
  const res = await post(base + 'advance', teacher, { seconds: 60 })
  assert.equal(res.statusCode, 200)
  assert.ok(JSON.parse(await update).alarms.some((a: { id: string }) => a.id === 'trip:L13'))
  ws.terminate()
  const command = {
    id: 'demo',
    version: res.json().version,
    intent: { kind: 'generator', target: 'G1', mw: 200 },
  }
  const issued = await post(base + 'actions', alice, command)
  assert.equal(issued.json().receipt.status, 'pending')
  await f.close()
  f = await app(dir)
  await f.ready()
  assert.equal((await get(base + 'truth', teacher)).statusCode, 403)
  teacher = await signIn()
  const restored = await get(base + 'observation', alice)
  assert.equal(restored.json().pending.length, 1)
  await post(base + 'advance', teacher, { seconds: 10 })
  assert.equal((await post(base + 'actions', alice, command)).json().receipt.status, 'executed')
  await post(base + 'finish', alice)
  const report = (await get(base + 'evaluation', alice)).json<Report>()
  assert.equal(report.elapsed, 70)
  assert.ok(report.actions.length > 0)
  assert.doesNotMatch(JSON.stringify(report), /PRIVATE_SENTINEL/)
  const fork = await post(base + 'branch', alice, { v: 0 })
  assert.notEqual(fork.json().id, e.id)
  assert.equal(fork.json().mode, 'practice')
  const replay = await get(base + 'replay?v=0', alice)
  assert.equal(replay.json().t, 0)
  const decision = {
    ruleId: 'TR-05',
    v: report.conditions.find((c) => c.rule.id === 'TR-05')!.v,
    reason: '观察员补录',
    decision: '符合',
  }
  assert.equal((await post(base + 'review', alice, decision)).statusCode, 403)
  assert.equal((await post(base + 'review', teacher, decision)).json()[0].original, '无法判定')
  assert.deepEqual((await get(base + 'evaluation', alice)).json().scores, report.scores)
})
test('leaving an instructor shift restores the original learner and revokes the grant', async (t) => {
  const dir = mkdtempSync('/tmp/tide-shift-')
  const f = await app(dir)
  t.after(() => f.close())
  const init = await f.inject({ url: '/api/models' })
  const cookie = 'tide=' + init.cookies[0].value
  const actor = init.json().actor
  const created = await f.inject({
    method: 'POST',
    url: '/api/episodes',
    headers: { cookie },
    payload: { options: { model: 'lab' } },
  })
  const path = '/api/episodes/' + created.json().id + '/'
  const enter = await f.inject({
    method: 'POST',
    url: '/api/login',
    headers: { cookie },
    payload: { role: 'instructor', key: readFileSync(resolve(dir, 'instructor.key'), 'utf8') },
  })
  const auth = enter.cookies.map((c) => c.name + '=' + c.value).join('; ')
  assert.equal((await f.inject({ url: path + 'truth', headers: { cookie: auth } })).statusCode, 200)
  const exit = await f.inject({
    method: 'POST',
    url: '/api/login',
    headers: { cookie: auth },
    payload: { role: 'learner' },
  })
  assert.deepEqual(exit.json(), actor)
  const returned = 'tide=' + exit.cookies.find((c) => c.name === 'tide')!.value
  assert.equal((await f.inject({ url: path + 'observation', headers: { cookie: returned } })).statusCode, 200)
  assert.equal((await f.inject({ url: path + 'truth', headers: { cookie: auth } })).statusCode, 403)
})
