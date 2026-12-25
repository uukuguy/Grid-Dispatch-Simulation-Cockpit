import { test } from 'node:test'
import assert from 'node:assert/strict'
import { demoGrid, portfolio } from '../engine/model'
import { Episode } from '../engine/episode'
import { generate, CreateSchema } from '../engine/scenario'
import { topology, atlasState, openAtlas, STRIDE, HEADER } from '../engine/atlas'
import { fitRegion, frame } from '../web/src/atlasDraw'
import { positionAtlas, WIDTH, HEIGHT } from '../web/src/atlasLayout'

test('full-network geometry covers every individual bus and connecting asset on every grid', () => {
  for (const model of portfolio) {
    const grid = demoGrid(model.id)
    const t = topology(grid)
    const geo = positionAtlas(t, grid.model.areas)
    assert.equal(t.buses.length, model.buses)
    assert.equal(geo.ids.size, t.buses.length + grid.edges.length + grid.model.dc.length)
    assert.equal(
      geo.size.reduce((a, b) => a + b),
      model.buses
    )
    assert.equal(new Set(geo.points.map(([x, y]) => x.toFixed(4) + ',' + y.toFixed(4))).size, model.buses)
    for (const [x, y] of geo.points) assert.ok(x > 0 && x < WIDTH && y > 0 && y < HEIGHT)
    grid.edges.forEach((edge, i) => {
      const [id, , a, b] = t.links[i]
      assert.equal(edge.id, id)
      assert.equal(edge.from, t.buses[a][0])
      assert.equal(edge.to, t.buses[b][0])
    })
    if (model.id === 'union') {
      assert.equal(geo.hubs.length, 8)
      for (const [w, h] of [
        [1020, 488],
        [346, 314],
        [1730, 508],
        [410, 770],
      ]) {
        for (let index = 0; index < geo.hubs.length; index++) {
          const camera = frame(fitRegion({ geo, table: t }, index, w, h), w, h)
          let total = 0
          geo.points.forEach(([x, y], i) => {
            if (geo.owner[i] !== index) return
            const u = camera.x + x * camera.k,
              v = camera.y + y * camera.k
            assert.ok(u >= 0 && u < w && v >= 0 && v < h, 'province ' + index + ' clipped on ' + w + 'x' + h)
            total++
          })
          assert.equal(total, geo.size[index])
        }
      }
    }
  }
})
test('transferable fields show only observable measurements, exact breaker masks and the requested frame', () => {
  const e = new Episode(
    generate(CreateSchema.parse({ mode: 'exam', model: 'harbor' }), {
      latency: 10,
      events: [
        { at: 5, type: 'trip', target: 'L24' },
        { at: 6, type: 'telemetry', target: 'B3D001.3' },
        { at: 8, type: 'trip', target: 'T57' },
      ],
    })
  )
  const graph = topology(e.grid)
  const bus = (id: string) => HEADER + STRIDE * e.grid.busIndex.get(id)!
  const edge = (id: string) => HEADER + STRIDE * (e.grid.buses.length + e.grid.edgeIndex.get(id)!)
  e.advance(10)
  let o = e.observe()
  let f = openAtlas(atlasState(e, o.version), graph, o.version, o.meterVersion)
  assert.equal(f[edge('L24') + 2], 3)
  assert.ok(Number.isFinite(f[bus('B3D001.3')]))
  assert.equal(f[bus('B7D001.2') + 2], 1)
  e.advance(10)
  o = e.observe()
  const packet = atlasState(e, o.version)
  f = openAtlas(packet, graph, o.version, o.meterVersion)
  assert.equal(f[3], 10)
  assert.ok(f[edge('L24') + 2] & 4)
  assert.ok(Number.isNaN(f[bus('B3D001.3')]))
  assert.equal(f[bus('B3D001.3') + 2], 5)
  assert.equal(f[bus('B7D001.2') + 2], 0)
  assert.ok(Number.isNaN(f[bus('B7D001.2')]))
  assert.throws(() => openAtlas(packet, graph, 0, o.meterVersion))
  assert.throws(() => openAtlas(packet, graph, o.version, 0))
  const saved = openAtlas(atlasState(e, 0), graph, 0, 0)
  assert.equal(saved[edge('L24') + 2], 3)
})
test('national graph contains measured DC terminals in addition to the AC solver branches', () => {
  const ep = Episode.reset(CreateSchema.parse({ model: 'union', course: 'intertie' }))
  const graph = topology(ep.grid)
  const d = graph.links.findIndex((x) => x[0] === 'D10')
  assert.ok(d >= ep.grid.edges.length)
  const field = openAtlas(atlasState(ep, 0), graph, 0, 0)
  assert.equal(field[HEADER + STRIDE * (graph.buses.length + d)], 480)
  assert.equal(graph.buses[graph.links[d][2]][0], 'U1')
  const detail = ep.detail(ep.grid.groups.get('A7-B9D001')!)
  assert.equal(
    field[HEADER + STRIDE * ep.grid.busIndex.get(detail.buses[0].id)!],
    Math.fround(detail.buses[0].vm!)
  )
})
