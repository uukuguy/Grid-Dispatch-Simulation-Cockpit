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

test('frequency and phase readout distinguish a calibrated antiphase sinusoid from missing channels', async () => {
  const { analyseSwing } = await import('../engine/swingAnalysis')
  const tone = Array.from({ length: 1001 }, (_, i) => 8 * Math.sin((2 * Math.PI * i * 0.5) / 50))
  const signal = {
    origin: 'teaching' as const,
    frequency: [tone, tone.map((x) => -x), tone.map(() => null)],
    flow: [],
    length: tone.length,
    hz: 50,
  }
  const stats = analyseSwing(signal, 0, 0.5)
  assert.ok(Math.abs(Math.abs(stats.readings[1].phase!) - 180) < 1e-6)
  assert.ok(Math.abs(analyseSwing(signal, 0).frequency - 0.5) < 0.03)
  assert.equal(stats.readings[2].phase, null)
  assert.equal(stats.readings[2].crossing, null)
})
test('archived PMU windows cannot mix versions, cross as_of, fill gaps or silently fall back to simulation', async () => {
  const { readPmu } = await import('../engine/pmu')
  const net = two(),
    q = { scope: 'test', topologyVersion: 0, startMs: 100, endMs: 140, asOfMs: 150 }
  const window = {
    schema: 'pmu-window-1',
    count: 3,
    nominalHz: 50,
    samplesPerSec: 50,
    startMs: 100,
    scope: 'test',
    topologyVersion: 0,
    publishedMs: 149,
    frequencyHz: [{ asset: 'x', values: [50, 50.001, null] }],
    incrementalMW: [{ asset: 'xy', values: [0, -1, 1] }],
  }
  const read = (body: unknown) => readPmu({ readWindow: async () => body }, q, net)
  const t = await read(window)
  assert.equal(t.origin, 'pmu')
  assert.deepEqual(t.frequency[1], [null, null, null])
  assert.ok(Math.abs(t.frequency[0][1]! - 1) < 1e-10)
  assert.equal(t.frequency[0][2], null)
  assert.equal(t.flow[0][1], -1)
  await assert.rejects(read({ ...window, publishedMs: 151 }), /时标/)
  await assert.rejects(read({ ...window, topologyVersion: 1 }), /版本/)
  await assert.rejects(
    read({ ...window, frequencyHz: [...window.frequencyHz, ...window.frequencyHz] }),
    /映射/
  )
  await assert.rejects(
    readPmu(
      {
        readWindow: async () => {
          throw Error('未连接')
        },
      },
      q,
      net
    ),
    /未连接/
  )
})
test('continuous torque sustains signed wavefronts at the source and finite torque rings down', async () => {
  const { forcing } = await import('../engine/swing')
  const { crests, wavefronts } = await import('../web/src/ripples')
  const sustain = { ...p, type: 'continuous' as const, damping: 'strong' as const }
  const stop = { ...sustain, type: 'forced' as const }
  assert.equal(forcing(stop, 16.5), 0)
  assert.ok(Math.abs(forcing(sustain, 16.5) + sustain.amplitude) < 1e-12)
  const a = simulateSwing(two(), sustain),
    b = simulateSwing(two(), stop)
  assert.deepEqual(a.frequency[0].slice(0, 376), b.frequency[0].slice(0, 376))
  const events = crests(a, 0)
  assert.ok(events.some((e) => e.tick > 900 && e.delta > 0))
  assert.ok(events.some((e) => e.tick > 900 && e.delta < 0))
  assert.deepEqual(crests({ ...a, origin: 'pmu' }, 0), [])
  assert.deepEqual(crests({ ...a, frequency: [[0, null, 2, 0, 1, null, 0]] }, 0), [])
  const start = events[0].tick
  assert.deepEqual(wavefronts(events, start, a.hz, 1000), [])
  const one = wavefronts(events, start + 5, a.hz, 1000)
  assert.equal(one.length, 1)
  assert.ok(one[0].radius < wavefronts(events, start + 8, a.hz, 1000)[0].radius)
  assert.deepEqual(wavefronts(events, start + 5, a.hz, 1000), one)
  assert.deepEqual(wavefronts([events[0]], a.length - 1, a.hz, 1000), [])
  const last = (x: typeof a) => Math.max(...x.frequency[0].slice(950).map((v) => Math.abs(v!)))
  assert.ok(last(a) > 100 * last(b))
})

test('colour strength is monotone with fixed units and preserves station polarity and inactive branches', async () => {
  const { response } = await import('../web/src/ripples')
  const ramp = Array.from({ length: 101 }, (_, i) => response(i, 100))
  assert.ok(ramp.every((r, i) => i === 0 || r.gain > ramp[i - 1].gain))
  assert.ok(new Set(ramp.map((x) => x.ink)).size > 85)
  assert.equal(response(1, 0).gain, 1)
  assert.equal(response(-8, 100).gain, response(8, 100).gain)
  assert.notEqual(response(-8, 100).ink, response(8, 100).ink)
  assert.equal(response(-8, 100, false).ink, response(8, 100, false).ink)
  assert.notEqual(response(null, 100, false).ink, response(0, 100, false).ink)
})
