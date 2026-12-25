import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reduceNetwork, simulateSwing, type Excitation, type SwingNetwork } from '../engine/swing'
import { swingGraph } from '../engine/swingGraph'
import { Episode } from '../engine/episode'
import { generate, CreateSchema } from '../engine/scenario'
import data from '../data/swing.json'

const p: Excitation = { source: 'x', type: 'pulse', amplitude: 8, frequency: 0.5, damping: 'normal' }
function two(): SwingNetwork {
  return {
    scope: 'test',
    name: '对称双机',
    version: 0,
    nodes: ['x', 'y'].map((id) => ({ id, name: id, mass: 10, role: '等值', available: true })),
    edges: [{ id: 'xy', name: '桥', a: 0, b: 1, state: 'on', k: 80 }],
  }
}
test('two equal rotors follow the closed-form damped relative swing after pulse removal', () => {
  const out = simulateSwing(two(), p)
  const i = Math.round(0.64 * out.hz)
  const angle = out.flow[0][i]! / 80
  const omega = ((out.frequency[0][i]! - out.frequency[1][i]!) * 2 * Math.PI) / 1000
  const decay = data.damping.normal / 2
  const wd = Math.sqrt((2 * 80) / 10 - decay ** 2)
  assert.ok(Math.abs(angle) > 0.001)
  for (let j = i; j < out.length; j++) {
    const t = (j - i) / out.hz
    const analytic =
      Math.exp(-decay * t) * (angle * Math.cos(wd * t) + ((omega + decay * angle) * Math.sin(wd * t)) / wd)
    assert.ok(Math.abs(out.flow[0][j]! - analytic * 80) < 1e-6)
  }
  assert.ok(out.flow[0][5]! < 0)
  assert.ok(out.frequency[0][5]! < out.frequency[1][5]!)
})
test('a broken AC link carries no swing to an independent area, and no measurement is fabricated', () => {
  const net = two()
  net.edges[0].state = 'trip'
  const out = simulateSwing(net, p)
  assert.ok(out.frequency[1].every((x) => x === 0))
  assert.ok(out.flow[0].every((x) => x === null))
  assert.deepEqual(out, simulateSwing(net, p))
})
test('passive bus elimination gives the expected series stiffness and rejects floating networks', () => {
  const net = two()
  net.nodes.push({ ...net.nodes[0], id: 'z', mass: 0 })
  net.edges[0].b = 2
  net.edges.push({ ...net.edges[0], id: 'zy', a: 2, b: 1 })
  const { W, K } = reduceNetwork(net)
  assert.deepEqual(W[2], [0.5, 0.5])
  assert.deepEqual(K, [
    [40, -40],
    [-40, 40],
  ])
  net.edges[0].state = 'bus'
  assert.deepEqual(reduceNetwork(net).W[2], [1, 0])
  net.edges.forEach((e) => (e.state = 'open'))
  assert.throws(() => simulateSwing(net, p), /参考电源/)
})
test('the eight area and station-level views are derived from the measured topology, excluding DC', () => {
  const sc = generate(CreateSchema.parse({ model: 'union' }))
  const ep = new Episode({ ...sc, profile: { ...sc.profile, buses: 100 } })
  const o = ep.observe()
  const before = ep.frames.length
  for (const scope of ['national', ...o.areas.map((a) => a.id)]) {
    const net = swingGraph(o, scope)
    const source = net.nodes.find((v) => v.mass > 0)!.id
    const a = simulateSwing(net, { ...p, source, type: 'forced' })
    assert.ok(a.frequency.flat().every((x) => x !== null && Number.isFinite(x)))
    assert.ok(a.frequency.every((t) => t.some((x) => Math.abs(x!) > 0.001)))
    if (scope === 'national') {
      assert.equal(net.nodes.length, 8)
      assert.equal(net.edges.length, 12)
      assert.ok(net.edges.every((e) => e.id.startsWith('X')))
    }
    if (scope === 'A0') {
      const at = (id: string) => a.frequency[net.nodes.findIndex((v) => v.id === id)]
      assert.deepEqual(at('B4'), at('B5'))
    }
  }
  assert.equal(ep.frames.length, before)
  const original = swingGraph(o, 'A6')
  const beforeTrace = simulateSwing(original, { ...p, source: 'A6-B1' })
  const ix = original.edges.findIndex((e) => e.id === 'A6-L45')
  assert.ok(beforeTrace.flow[ix].every((x) => x === null))
  const changed = structuredClone(o)
  changed.network.edges.find((e) => e.id === 'A6-L45')!.positions = [true, true]
  const newTrace = simulateSwing(swingGraph(changed, 'A6'), { ...p, source: 'A6-B1' })
  assert.notDeepEqual(newTrace.frequency, beforeTrace.frequency)
  assert.ok(newTrace.flow[ix].some((x) => Math.abs(x!) > 0.05))
  changed.network.buses.find((b) => b.id === 'A6-B2')!.missing = true
  assert.throws(() => swingGraph(changed, 'A6'), /待核/)
})
