import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DemoSource, importPair, decode, type Source } from '../engine/source'
import { IntranetSource } from '../server/connector'
import { initialStates, modelFor, portfolio } from '../engine/model'
const demo = new DemoSource(),
  timestamp = initialStates[0].timestamp
const params = {
  model_id: 'lab',
  version: modelFor(portfolio.find((p) => p.id === 'lab')!).version,
  timestamp,
}
const range = { start: timestamp, end: '2026-08-14T20:00:00+08:00' }
test('source freezes a mapped teaching model, timestamp and line end identities', async () => {
  const pair = await importPair(demo, params)
  assert.equal(pair.grid.buses.length, 9)
  assert.ok(Math.abs(pair.summary.balance!) < 1e-6)
  assert.equal(pair.network.quality, 'synthetic')
  await assert.rejects(importPair(demo, { ...params, version: '0' }), /版本/)
  await assert.rejects(importPair(demo, { ...params, timestamp: range.end }), /时标/)
})
test('no future forecast or agent output can be synthesized', async () => {
  const w = await demo.query('query_weather', {
    locations: ['北川'],
    time_range: range,
    as_of: timestamp,
    data_type: 'observed',
  })
  assert.equal(w.data.length, 1)
  await assert.rejects(
    demo.query('query_weather', {
      locations: ['北川'],
      time_range: range,
      as_of: timestamp,
      data_type: 'forecast',
    })
  )
  await assert.rejects(demo.query('query_agent', { topic: 'source_lookup', query: '状态' }))
  const query = { asset_ids: ['B1'], time_range: range, fields: ['p_mw' as const] }
  const ts = await demo.query('query_timeseries', query)
  assert.ok(ts.data.length > 1)
  assert.throws(() => decode('query_timeseries', query, { ...ts, data: [...ts.data, ...ts.data] }))
  const f = await demo.query('query_fault_history', {
    region: '中枢',
    asset_class: 'line',
    time_range: range,
  })
  assert.equal(f.data[0].block_id, f.data[1].block_id)
  const r = await demo.query('query_regulations', { scope: 'national', effective_at: timestamp })
  assert.ok(r.data.every((r) => r.status === '教学示例'))
  const p = await demo.query('query_interchange_plan', { section_ids: ['CENTRE'], time_range: range })
  assert.equal(p.data[0].mw, 280)
})
test('read-only gateway validates TLS, authenticated envelope ID and bounded retry', async () => {
  assert.throws(() => new IntranetSource('http://example.invalid'))
  const ids: string[] = []
  const gateway = new IntranetSource('https://example.invalid', undefined, 100, async (_, options) => {
    const { operation, request_id, params } = JSON.parse(String(options?.body))
    ids.push(request_id)
    if (ids.length === 1) return new Response(null, { status: 503 })
    return Response.json({ ...(await demo.query(operation, params)), request_id })
  })
  const p = await gateway.query('load_grid_model', { model_id: params.model_id, version: params.version })
  assert.equal(p.request_id, ids[0])
  assert.equal(ids.length, 2)
  assert.equal(ids[0], ids[1])
  const broken = new IntranetSource('https://example.invalid', undefined, 100, async () =>
    Response.json({ text: 'not structured' })
  )
  await assert.rejects(broken.query('load_operating_snapshot', params), /质量/)
})
