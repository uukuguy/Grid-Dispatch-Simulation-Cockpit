import { demoGrid } from '../engine/model'
import { initialPhysical, ACSolver } from '../engine/power'
import { meters } from '../engine/instruments'
import config from '../data/config.json'
import { readFileSync } from 'node:fs'
import { z } from 'zod'
const plan = z.record(z.string(), z.number()).parse(JSON.parse(readFileSync(0, 'utf8')))
const grid = demoGrid('lab'),
  p = { ...initialPhysical(grid), locked: {}, missing: {} }
p.unavailable.L24 = true
p.opened['L24:F'] = true
p.opened['L24:T'] = true
const solver = new ACSolver(grid)
function check() {
  const r = solver.solve(p)
  if (!r.valid) throw Error('交流复核不收敛')
  const { summary: m, warnings } = meters(grid, p, r, config)
  return {
    peak: m.peak,
    minVm: m.minV,
    maxVm: m.maxV,
    external: m.external,
    losses: m.losses,
    balance: m.balance,
    violations: warnings.filter((w) => !w.id.startsWith('trip:')).map((w) => w.text),
  }
}
const before = check()
for (const u of grid.model.generators) {
  const mw = plan[u.id]
  if (
    !Number.isFinite(mw) ||
    mw < u.min - 1e-6 ||
    mw > u.max + 1e-6 ||
    Math.abs(p.units[u.id].p - mw) > (30 - u.delay) * u.ramp + 1e-5
  )
    throw Error('方案超出可达出力范围')
  p.units[u.id].p = mw
  p.units[u.id].target = mw
}
const after = check()
console.log(JSON.stringify({ before, after }))
