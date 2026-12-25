import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Episode } from '../engine/episode'
import { CreateSchema } from '../engine/scenario'
import { equippedGrid, feederGrid, attachFeeder } from '../engine/oscGrid'
import { swingGraph } from '../engine/swingGraph'
import { simulateSwing, forcing, type SwingNetwork } from '../engine/swing'
import { absPeak } from '../engine/swingAnalysis'
const p = {
  type: 'continuous' as const,
  damping: 'normal' as const,
  amplitude: 0.12,
  frequency: 0.625,
  atBus: true,
}
test('Kron reduction transfers a passive source to both ends of a symmetric corridor, retaining the injection offset', () => {
  const net: SwingNetwork = {
    scope: 'trial',
    name: '三站',
    version: 0,
    nodes: ['a', 'b', 'load'].map((id, i) => ({
      id,
      name: id,
      mass: i === 2 ? 0 : 10,
      available: true,
      role: '示例',
    })),
    edges: [0, 1].map((a) => ({ id: String(a), name: String(a), a, b: 2, state: 'on', k: 80 })),
  }
  const source = { ...p, source: 'load' }
  const r = simulateSwing(net, source)
  for (let j = 0; j < r.length; j++) {
    const delta = forcing(source, j / r.hz)
    assert.ok(Math.abs(r.flow[0][j]! + delta / 2) < 1e-9)
    assert.ok(Math.abs(r.flow[1][j]! + delta / 2) < 1e-9)
    assert.equal(r.frequency[0][j], r.frequency[1][j])
  }
  assert.notDeepEqual(r.frequency[0], r.frequency[2])
  assert.throws(() => simulateSwing(net, { ...source, atBus: false }), /电源/)
})
test('feeder injection on the actual network conserves incremental power on radial, ring and mesh paths and leaves AC unchanged', () => {
  for (const model of ['ridge', 'metro', 'harbor', 'isles']) {
    const e = Episode.reset(CreateSchema.parse({ model })),
      o = e.observe()
    const { grid, fleets } = equippedGrid(o, model)
    const total = (n: SwingNetwork) => n.nodes.reduce((a, b) => a + b.mass, 0)
    assert.ok(Math.abs(total(grid) - total(swingGraph(o, model))) < 1e-10)
    assert.ok(fleets.length >= 3)
    const g = Array.from(e.grid.groups.values()).at(-1)!
    const f = feederGrid(e, g)
    const net = attachFeeder(grid, f)
    const source = { ...p, source: net.nodes.at(-3)!.id }
    const result = simulateSwing(net, source)
    const superbus = net.nodes.map((_, i) => i)
    for (const e of net.edges)
      if (e.state === 'bus') {
        const b = superbus[e.b]
        for (let i = 0; i < superbus.length; i++) if (superbus[i] === b) superbus[i] = superbus[e.a]
      }
    for (let j = 0; j < result.length; j += 10) {
      const balance = net.nodes.map(() => 0)
      net.edges.forEach((edge, k) => {
        const flow = result.flow[k][j] ?? 0
        balance[superbus[edge.a]] += flow
        balance[superbus[edge.b]] -= flow
      })
      net.nodes.forEach((n, i) => {
        if (!n.mass && n.available && superbus[i] === i)
          assert.ok(
            Math.abs(balance[i] - (n.id === source.source ? forcing(source, j / result.hz) : 0)) < 1e-8,
            n.id + ' ' + balance[i]
          )
      })
    }
    const at = (id: string) => result.frequency[net.nodes.findIndex((n) => n.id === id)]
    assert.notDeepEqual(at(fleets[0].units[0]), at(fleets[0].units[1]))
    assert.ok(absPeak(at(fleets[0].units[0])) > 0)
    assert.deepEqual(o, e.observe())
  }
})
