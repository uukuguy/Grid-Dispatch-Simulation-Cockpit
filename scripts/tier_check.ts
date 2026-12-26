/** Re-run the same electrical lessons with each difficulty's actual event queue.
 * Never distributed inside the learner bundle. */
import { drill, modelForCourse } from './drill'
import { courses } from '../engine/scenario'
import { tiers, type Tier } from '../engine/difficulty'
import { evaluate } from '../engine/evaluation'
import assert from 'node:assert/strict'
const band = (process.argv[2] ?? 'expert') as Tier
assert.ok(tiers.includes(band))
const seed = Number(process.argv[3] ?? 20261224)
const selected = process.argv.slice(4)
const joint = process.env.JOINT === '1'
const catalog = courses.filter(
  (c) =>
    (!joint || (c.model !== 'union' && c.models.includes('union'))) &&
    (!selected.length || selected.includes(c.id))
)
if (selected.length)
  assert.equal(catalog.length, new Set(selected).size, 'Unknown or incompatible course selected')
assert.ok(catalog.length)
const results = []
for (const { id } of catalog) {
  const model = joint ? 'union' : modelForCourse(id)
  try {
    const ep = drill(id, model, false, seed, band)
    const report = evaluate(ep),
      m = report.mission!
    const faults = ep.scenario.events.filter((e) => e.type === 'trip').length
    const { orders, riskSeconds } = m.training
    const summary = {
      id,
      model,
      stars: m.stars,
      steps: m.progress.reached,
      total: m.progress.list.length,
      faults,
      extra: m.aftershock?.id,
      hold: m.required,
      used: m.used,
      orders,
      safety: report.scores.safety,
      exposure: m.budget?.exposure ?? m.dutyRisk?.exposure,
      riskSeconds,
      coverage: report.coverage,
    }
    results.push(summary)
    assert.equal(ep.s.phase, 'truncated')
    assert.equal(
      m.stars,
      3,
      JSON.stringify({
        ...summary,
        missed: m.progress.list.filter((p) => !p.live).map((p) => p.id),
        hint: m.hint,
        violations: report.conditions.filter((c) => c.verdict === '不符合').map((c) => c.evidence),
      })
    )
    assert.equal(summary.steps, summary.total)
    assert.equal(m.progress.lost, 0)
    assert.equal(report.coverage, 1)
    assert.ok(report.actions.every((a) => a.status === 'executed'))
    assert.ok(report.conditions.every((c) => c.verdict !== '不符合'))
    if (band === 'expert') assert.ok(m.aftershock?.confirmed && m.aftershock?.inService)
    console.error('PASS', id, m.aftershock?.id ?? '', m.used, m.budget?.exposure ?? '')
  } catch (error) {
    console.error('FAIL', id, (error as Error).message.split('\n')[0])
    process.exitCode = 1
  }
}
console.log(JSON.stringify({ band, seed, results }, null, 2))
