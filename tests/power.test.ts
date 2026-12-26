import { test } from 'node:test'
import assert from 'node:assert/strict'
import { demoGrid, checkModel, ModelSchema, SnapshotSchema } from '../engine/model'
import { ACSolver, initialPhysical, DARK, UNVERIFIED } from '../engine/power'
import { meters } from '../engine/instruments'
import config from '../data/config.json'
const close = (a: number, b: number, tol = 1e-5) => assert.ok(Math.abs(a - b) < tol, `${a} != ${b}`)
test('initial model parameters, power balance and AC reference', () => {
  const g = demoGrid('harbor')
  assert.equal(g.buses.length, 2304)
  const s = initialPhysical(g),
    r = new ACSolver(g).solve(s)
  assert.ok(r.valid)
  close(r.balance!, 0)
  close(r.external!, 110.92451936)
  close(r.loading[g.edgeIndex.get('L24')!], 83.41599856)
  assert.throws(() => ModelSchema.parse({ ...g.model, baseMva: -1 }))
  assert.throws(() => checkModel(g.model, { ...g.initial, output: {} }), /G1/)
  assert.throws(() => SnapshotSchema.parse({ ...g.initial, timestamp: '2025' }))
})
test('a converged solution can still violate an external exchange limit', () => {
  const g = demoGrid('works')
  const s = { ...initialPhysical(g), locked: {}, missing: {} }
  s.units.G2.online = false
  const solution = new ACSolver(g).solve(s)
  assert.ok(solution.valid)
  close(solution.balance!, 0)
  const view = meters(g, s, solution, config)
  assert.ok(view.summary.external! > g.model.boundary.max)
  assert.ok(view.summary.exchangeExceeded)
  assert.ok(view.warnings.some((w) => w.id === 'exchange' && w.target === g.model.boundary.bus))
})

test('opening the far breaker keeps a charged stub, not an unavailable line', () => {
  const g = demoGrid('lab'),
    p = initialPhysical(g),
    solver = new ACSolver(g),
    i = g.edgeIndex.get('L24')!
  const a = solver.solve(p)
  p.opened['L24:T'] = true
  const b = solver.solve(p)
  assert.equal(b.mask[i], 1)
  assert.notEqual(a.p[i], b.p[i])
  assert.ok(Math.abs(b.q[i]) > 1)
  assert.equal(b.pt[i], 0)
  p.unavailable.L24 = true
  const c = solver.solve(p)
  assert.equal(c.mask[i], 0)
  assert.ok(Number.isNaN(c.q[i]))
})
test('coupler splits supply, unverified generation island is different from dark load', () => {
  const g = demoGrid('county'),
    s = initialPhysical(g),
    solver = new ACSolver(g)
  s.opened.C45 = true
  s.opened['L65:T'] = true
  let r = solver.solve(s)
  assert.equal(r.supply[g.busIndex.get('B7')!], DARK)
  assert.ok(Number.isNaN(r.vm[6]))
  assert.ok(r.valid)
  s.opened['L36:F'] = true
  r = solver.solve(s)
  assert.equal(r.supply[5], UNVERIFIED)
  s.units.G3.online = false
  assert.equal(solver.solve(s).supply[5], DARK)
})
test('iteration failure preserves input and marks all AC results unknown', () => {
  const g = demoGrid('lab'),
    s = initialPhysical(g)
  s.opened['L24:T'] = true
  const f = new ACSolver(g, { ...config.solver, iterations: 1 }).solve(s)
  assert.ok(!f.valid && f.vm.every(Number.isNaN))
  assert.equal(f.external, null)
  assert.equal(f.mask[g.edgeIndex.get('L24')!], 1)
})
test('50k bus interconnected grid solves interties and DC losses', () => {
  const g = demoGrid('union'),
    s = initialPhysical(g)
  assert.equal(g.buses.length, 50000)
  assert.equal(g.model.areas.length, 8)
  const solver = new ACSolver(g),
    r = solver.solve(s)
  assert.ok(r.valid, r.error)
  close(r.balance!, 0)
  const view = () => ({ ...s, locked: {}, missing: {} })
  const normal = meters(g, view(), r, config)
  assert.equal(normal.warnings.length, 0)
  assert.equal(r.dc.D10, 480)
  assert.ok(Math.abs(normal.sections.find((v) => v.id === 'EAST')!.flow!) < 340)
  s.dc.D10.online = false
  const loss = solver.solve(s)
  assert.ok(loss.valid)
  close(loss.balance!, 0)
  assert.equal(loss.dc.D10, 0)
  assert.ok(meters(g, view(), loss, config).warnings.some((v) => v.id === 'section:EAST'))
  assert.ok(Math.abs(r.p[g.edgeIndex.get('X40')!] - loss.p[g.edgeIndex.get('X40')!]) > 10)
})

test('each standalone region has its own backbone and maps into the interconnected system', () => {
  const joint = demoGrid('union')
  const nodes = new Set<number>()
  const circuits = new Set<string>()
  for (const [i, id] of [
    'harbor',
    'valley',
    'plains',
    'metro',
    'works',
    'isles',
    'ridge',
    'flex',
  ].entries()) {
    const g = demoGrid(id)
    const pre = i ? 'A' + i + '-' : ''
    nodes.add(g.main.buses.length)
    circuits.add(
      g.main.edges
        .map((k) => g.edges[k].from + '-' + g.edges[k].to)
        .sort()
        .join(',')
    )
    assert.equal(g.profile.short, joint.model.areas[i].name)
    for (const k of g.main.edges) {
      const e = g.edges[k],
        line = joint.edge(pre + e.id)
      assert.deepEqual([line.kind, line.from, line.to], [e.kind, pre + e.from, pre + e.to])
    }
    for (const generator of g.model.generators)
      assert.equal(joint.model.generators.find((u) => u.id === pre + generator.id)?.bus, pre + generator.bus)
  }
  assert.equal(nodes.size, 8)
  assert.equal(circuits.size, 8)
  assert.equal(joint.main.buses.length, 100)
  assert.equal(joint.buses.filter((b) => b.kv === 1000).length, 8)
})
