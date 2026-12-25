import { demoGrid } from '../engine/model'
import { ACSolver, initialPhysical } from '../engine/power'
const grid = demoGrid(process.argv[2] || 'lab')
const s = initialPhysical(grid),
  solver = new ACSolver(grid)
const cases = []
for (const name of ['initial', 'one-ended', 'trip', 'tie-open', 'redispatch']) {
  if (name === 'one-ended') s.opened['L24:F'] = true
  if (name === 'trip') {
    s.unavailable.L24 = true
    s.opened['L24:T'] = true
  }
  if (name === 'tie-open') {
    s.opened.C45 = true
    s.opened['L58:T'] = false
  }
  if (name === 'redispatch') {
    s.units.G2.p *= 0.95
    s.units.G3.p *= 1.1
  }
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
console.log(JSON.stringify({ model: grid.model, edges: grid.edges, buses: grid.buses, cases }))
