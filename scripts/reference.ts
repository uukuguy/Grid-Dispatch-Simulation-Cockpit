import { demoGrid } from '../engine/model'
import { ACSolver, initialPhysical } from '../engine/power'
const profile = process.argv[2] || 'lab'
const grid = demoGrid(profile)
const s = initialPhysical(grid),
  solver = new ACSolver(grid)
// Each selected line has an alternate energized path before switching. The
// one-ended test therefore compares line charging, not an island convention.
const tested =
  ({ valley: 'L46', plains: 'L45', isles: 'L34', ridge: 'L49' } as Record<string, string>)[profile] ?? 'L24'
const standby = Object.keys(s.opened).find((k) => s.opened[k] && k.endsWith(':T') && !k.includes('-'))
if (!standby || !grid.edgeIndex.has(tested) || s.opened[tested + ':T'] || s.opened[tested + ':F'])
  throw Error('Invalid reference switching configuration')
const cases = []
const steps = ['initial', 'one-ended', 'trip', 'transfer', 'redispatch']
if (grid.model.generators.find((u) => u.id === 'G1')?.voltageControl) steps.push('voltage')
for (const name of steps) {
  if (name === 'one-ended') s.opened[tested + ':F'] = true
  if (name === 'trip') {
    s.unavailable[tested] = true
    s.opened[tested + ':T'] = true
  }
  if (name === 'transfer') {
    if (grid.edgeIndex.has('C45')) s.opened.C45 = true
    if (grid.edgeIndex.has('C78')) s.opened.C78 = false
    s.opened[standby] = false
  }
  if (name === 'redispatch') {
    s.units.G2.p *= 0.95
    s.units.G3.p *= 1.05
  }
  if (name === 'voltage') s.units.G1.voltageTarget = 1.04
  const r = solver.solve(s)
  if (!r.valid) throw Error(r.error)
  cases.push({
    name,
    s: structuredClone(s),
    vm: Array.from(r.vm),
    p: Array.from(r.p),
    q: Array.from(r.q),
    loading: Array.from(r.loading),
    external: r.external,
  })
}
console.log(
  JSON.stringify({ tested, standby, model: grid.model, edges: grid.edges, buses: grid.buses, cases })
)
