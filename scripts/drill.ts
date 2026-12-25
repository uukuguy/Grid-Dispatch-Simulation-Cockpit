/** Fixed teaching paths, isolated from the learner bundle. Each action uses the public command semantics. */
import { Episode } from '../engine/episode'
import type { Intent } from '../engine/commands'
import { courses as catalog, generate, CreateSchema } from '../engine/scenario'
import { evaluate } from '../engine/evaluation'
import { strict as assert } from 'node:assert'
import { pathToFileURL } from 'node:url'
export const courses = catalog.map((c) => c.id)
export const modelForCourse = (course: string) => catalog.find((c) => c.id === course)?.model ?? 'lab'
export function drill(course: string, model = modelForCourse(course), trace = false) {
  const scenario = generate(CreateSchema.parse({ course, model }))
  const ep = new Episode(scenario, 'demo-' + model + '-' + course)
  const { prefix, multiplier } = scenario.authority
  let count = 0
  function command(intent: Intent, reason: string) {
    const r = ep.command(
      {
        id: 'demo-' + String(++count).padStart(3, '0'),
        intent,
        version: ep.s.v,
        reason,
        ticket: intent.kind === 'switch' ? 'TG-' + String(count).padStart(3, '0') : '',
      },
      '示例学员'
    )
    assert.notEqual(r.status, 'rejected', r.message)
  }
  function advance(t: number) {
    if (ep.s.t < t) ep.advance(t - ep.s.t)
    assert.ok(ep.current.m.summary.valid, ep.current.m.summary.error)
    if (trace)
      console.error(
        t,
        ep.s.alarms.map((a) => a.text).join(' / '),
        Math.round(ep.current.m.summary.peak!),
        ep.current.m.sections.map((s) => Math.round(s.flow!))
      )
  }
  const acknowledge = () => {
    for (const a of ep.s.alarms)
      if (a.acked === null && /^(trip|derate):/.test(a.id))
        command({ kind: 'ack', target: a.id }, '已核实设备状态')
  }
  const close = (target: string) =>
    command({ kind: 'switch', target: prefix + target, closed: true }, '核验闭锁与开关位置，调整供电路径')
  const unit = (target: string, mw: number) =>
    command(
      { kind: 'generator', target: prefix + target, mw: mw * multiplier },
      '重新分配有功，减轻受端通道压力'
    )
  const add = (key: string, delta: number) =>
    unit(key, ep.grid.initial.output[prefix + key] / multiplier + delta)
  const dc = (target: string, mw: number) => command({ kind: 'dc', target, mw }, '核对换流站状态与输送计划')
  const restore = (key: string) => {
    close(key + ':F')
    advance(ep.s.t + 2)
    close(key + ':T')
    advance(ep.s.t + 2)
  }
  if (course.startsWith('peak-')) {
    advance(scenario.events[0].at)
    switch (course) {
      case 'peak-valley':
        add('G4', 52)
        break
      case 'peak-plains':
        add('G2', 97)
        break
      case 'peak-metro':
        add('G3', 48)
        add('G1', 33)
        break
      case 'peak-works':
        add('G1', 43)
        add('G2', 26)
        break
      case 'peak-isles':
        add('G2', 46)
        break
      case 'peak-ridge':
        add('G2', 36)
        break
      case 'peak-flex':
        add('G1', 56)
        add('G5', 40)
        break
    }
    advance(115)
    acknowledge()
  } else
    switch (course) {
      case 'cascade':
        advance(45)
        acknowledge()
        add('G3', -65)
        add('G4', 47)
        close('L68:T')
        advance(76)
        break
      case 'lull':
        advance(35)
        acknowledge()
        add('G2', 141)
        add('G6', 27)
        advance(95)
        acknowledge()
        break
      case 'downtown':
      case 'process':
      case 'island':
        advance(scenario.events[0].at)
        acknowledge()
        close({ downtown: 'L713:T', process: 'L810:T', island: 'L57:T' }[course])
        advance(ep.s.t + 2)
        break
      case 'pass':
        advance(45)
        acknowledge()
        close('L45:T')
        add('G3', -89)
        add('G2', -55)
        advance(78)
        break
      case 'storage':
        advance(35)
        acknowledge()
        add('G1', 69)
        add('G5', 44)
        add('G2', 36)
        advance(90)
        break
      case 'northbound':
        advance(40)
        acknowledge()
        add('A3-G3', 256)
        advance(90)
        acknowledge()
        advance(155)
        dc('D23', 500)
        advance(190)
        break
      case 'loop':
        advance(45)
        acknowledge()
        dc('D10', 570)
        advance(145)
        restore('X62')
        break
      case 'load':
        advance(65)
        command(
          { kind: 'agc', target: 'AGC', weights: { G1: 0.6, G2: 0.4 }, enabled: true, mw: 472 },
          '跟随晚峰，预留向上调节空间'
        )
        advance(160)
        break
      case 'outage':
      case 'history':
        advance(course === 'outage' ? 45 : 60)
        acknowledge()
        close('L58:T')
        advance(ep.s.t + 2)
        unit('G1', 134)
        unit('G3', 179)
        unit('G2', 274)
        advance(ep.s.t + 30)
        break
      case 'section':
        advance(20)
        acknowledge()
        advance(45)
        close('C45')
        advance(48)
        break
      case 'sequence':
        advance(20)
        acknowledge()
        advance(50)
        restore('L24')
        break
      case 'reserve':
        advance(40)
        acknowledge()
        unit('G3', 168)
        advance(85)
        acknowledge()
        advance(200)
        break
      case 'storm':
        advance(110)
        acknowledge()
        close('L58:T')
        advance(112)
        unit('G1', 134)
        unit('G3', 179)
        unit('G2', 274)
        advance(275)
        restore('L13')
        advance(330)
        restore('L34')
        break
      case 'intertie':
        advance(35)
        acknowledge()
        unit('G2', 1242)
        unit('G3', 496)
        advance(65)
        advance(95)
        acknowledge()
        advance(215)
        restore('X40')
        advance(260)
        break
      default:
        throw Error('未知演练')
    }
  advance(scenario.config.duration)
  return ep
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [course, model] = process.argv.slice(2)
  if (course === '--verify') {
    const results = courses.map((id) => {
      console.error('Verifying ' + id)
      const ep = drill(id)
      const r = evaluate(ep)
      assert.equal(r.coverage, 1)
      assert.equal(r.mission?.stars, 3, id)
      assert.equal(r.conditions.filter((f) => f.verdict === '不符合').length, 0)
      assert.ok(r.actions.every((a) => a.status === 'executed'))
      return {
        id,
        course: r.course.title,
        model: r.model.id,
        version: r.modelVersion,
        snapshot: r.snapshot.name,
        seed: ep.scenario.opts.seed,
        elapsed: r.elapsed,
        versions: ep.frames.length,
        commands: r.actions.length,
        stars: r.mission?.stars,
        coverage: r.coverage,
        ens: r.metrics.ens,
        thermalSeconds: r.metrics.thermal,
        unassessedRules: r.conditions.filter((f) => f.verdict === '无法判定').map((f) => f.rule.id),
        scores: r.scores,
      }
    })
    console.log(JSON.stringify(results, null, 2))
  } else {
    const ep = drill(course ?? 'outage', model, process.env.GRID_TRACE === '1')
    const report = evaluate(ep)
    console.error(report.mission?.stars, report.scores, report.mission?.hint)
    console.log(JSON.stringify(report, null, 2))
  }
}
