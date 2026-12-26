/** Fixed teaching paths, isolated from the learner bundle. Each action uses the public command semantics. */
import { secondBlock, type Tier } from '../engine/difficulty'
import { Episode } from '../engine/episode'
import type { Intent } from '../engine/commands'
import { courses as catalog, generate, CreateSchema } from '../engine/scenario'
import { evaluate } from '../engine/evaluation'
import { strict as assert } from 'node:assert'
import { pathToFileURL } from 'node:url'
export const courses = catalog.map((c) => c.id)
export const modelForCourse = (course: string) => catalog.find((c) => c.id === course)?.model ?? 'lab'
export function drill(
  course: string,
  model = modelForCourse(course),
  trace = false,
  seed?: number,
  tier?: Tier
) {
  const scenario = generate(CreateSchema.parse({ course, model, seed, tier }))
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
  // A second dispatch can interrupt an otherwise identical teaching path.
  // It must use the same receipt, delay and interlock semantics as the learner.
  const extra = scenario.events.filter((e) => e.block === secondBlock)
  const trip = extra.find((e) => e.type === 'trip')
  const repair = extra.find((e) => e.type === 'repair')
  let alerted = false,
    returned = false
  function advance(t: number) {
    if (trip && !alerted && t >= trip.at) {
      alerted = true
      if (ep.s.t < trip.at) ep.advance(trip.at - ep.s.t)
      command({ kind: 'ack', target: 'trip:' + trip.target }, '核对追加的线路退出')
    }
    if (repair && !returned && t >= repair.at) {
      returned = true
      if (ep.s.t < repair.at) ep.advance(repair.at - ep.s.t)
      restore(repair.target.slice(prefix.length))
    }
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
  const r = scenario.rubric
  const desk = scenario.course.model
  if (r?.kind === 'incident') {
    advance(scenario.events[0].at)
    acknowledge()
    switch (desk) {
      case 'isles':
        close('L57:T')
        advance(102)
        if (
          scenario.events.some((e) => e.type === 'repair' && e.target === 'L107') &&
          !ep.s.physical.unavailable.L107
        )
          restore('L107')
        break
      case 'harbor':
        close('L58:T')
        advance(ep.s.t + 2)
        unit('G1', 134)
        unit('G3', 179)
        unit('G2', 274)
        break
      case 'valley':
        add('G3', -65)
        add('G4', 47)
        close('L68:T')
        break
      case 'plains':
        add('G1', 35)
        advance(78)
        acknowledge()
        add('G2', 80)
        break
      case 'metro':
        close('L713:T')
        advance(ep.s.t + 2)
        close('L714:T')
        break
      case 'works':
        close('L810:T')
        advance(ep.s.t + 2)
        close('C78')
        break
      case 'ridge':
        close('L45:T')
        add('G3', -89)
        add('G2', -55)
        break
      case 'flex':
        add('G1', 60)
        advance(85)
        acknowledge()
        add('G5', 59)
        add('G4', 37)
        break
      case 'union':
        unit('G2', 1242)
        unit('G3', 496)
        advance(95)
        acknowledge()
        advance(215)
        restore('X40')
        break
      default:
        throw Error('未知应急场景')
    }
  } else if (r?.kind === 'regional' && r.followUp) {
    const disturbances = scenario.events.filter(
      (e) => e.block !== secondBlock && (e.type === 'trip' || e.type === 'derate')
    )
    const connect = (key: string) => {
      close(key.startsWith('C') ? key : key + ':T')
      advance(ep.s.t + 3)
    }
    const reclose = (key: string) => {
      advance(scenario.events.find((e) => e.type === 'repair' && e.target === prefix + key)!.at)
      restore(key)
    }
    const follow = () => {
      advance(disturbances[1].at)
      acknowledge()
    }
    advance(disturbances[0].at)
    acknowledge()
    switch (course) {
      case 'gorge':
        connect('L68')
        add('G4', 34)
        follow()
        reclose('L69')
        break
      case 'reservoir':
        add('G2', 39)
        follow()
        add('G4', 37)
        break
      case 'mist':
        add('G2', 31)
        follow()
        add('G4', 20)
        reclose('L28')
        break
      case 'ramp':
        add('G1', 38)
        follow()
        add('G2', 53)
        break
      case 'sands':
        connect('L129')
        follow()
        add('G2', 29)
        reclose('L412')
        break
      case 'hydrogen':
        add('G6', 25)
        follow()
        add('G2', 38)
        reclose('L45')
        break
      case 'runway':
        add('G3', 23)
        follow()
        add('G3', 58)
        reclose('L1012')
        break
      case 'triage':
        connect('L713')
        connect('L714')
        follow()
        add('G3', 42)
        break
      case 'nightshift':
        add('G1', 23)
        follow()
        add('G3', 39)
        reclose('L118')
        break
      case 'furnace':
        connect('L810')
        connect('C78')
        follow()
        add('G3', 37)
        break
      case 'compressor':
        reclose('L611')
        add('G1', 29)
        follow()
        add('G3', 32)
        break
      case 'kiln':
        add('G1', 27)
        follow()
        add('G2', 34)
        reclose('L34')
        break
      case 'lifeline':
        connect('L57')
        follow()
        add('G2', 44)
        reclose('L107')
        break
      case 'coldchain':
        add('G1', 19)
        follow()
        add('G2', 26)
        reclose('L135')
        break
      case 'crossing':
        connect('L57')
        follow()
        add('G1', 35)
        reclose('L34')
        break
      case 'whiteout':
        add('G2', 32)
        follow()
        add('G3', 21)
        reclose('L26')
        break
      case 'glacier':
        connect('L45')
        add('G3', scenario.authority.joint ? -120 : -61)
        follow()
        reclose('L49')
        add('G2', 36)
        break
      case 'dusk':
        add('G2', 35)
        follow()
        connect('L45')
        add('G2', 61)
        break
      case 'midnight':
        connect('L714')
        add('G1', 32)
        follow()
        add('G5', 32)
        break
      case 'headwater':
        add('G1', 40)
        follow()
        add('G5', 33)
        reclose('L115')
        break
      case 'comeback':
        add('G2', 28)
        follow()
        add('G5', 38)
        reclose('L811')
        break
      default:
        throw Error('缺少综合处置教学路径')
    }
  } else if (r?.kind === 'regional') {
    const tie = (line: string) => {
      close(line.endsWith(':T') || line.startsWith('C') ? line : line + ':T')
      advance(ep.s.t + 3)
    }
    advance(scenario.events[0].at)
    acknowledge()
    switch (course) {
      case 'quay':
        tie('L58')
        advance(155)
        restore('L48')
        break
      case 'fog':
        add('G1', 32)
        add('G2', 21)
        break
      case 'floodgate':
        add('G1', -59)
        add('G4', 37)
        break
      case 'spill':
        tie('L68')
        add('G1', 23)
        add('G4', 24)
        break
      case 'dust':
        add('G1', 35)
        advance(78)
        acknowledge()
        add('G2', 80)
        break
      case 'collector':
        tie('L129')
        break
      case 'clinic':
        tie('L713')
        tie('L714')
        break
      case 'compute':
        add('G3', 43)
        add('G1', -23)
        break
      case 'steel':
        tie('L810')
        tie('C78')
        break
      case 'oxygen':
        add('G1', 34)
        add('G2', 23)
        break
      case 'landing':
        tie('L57')
        advance(152)
        restore('L45')
        break
      case 'squall':
        add('G1', 16)
        add('G2', 19)
        break
      case 'mirror':
        add('G2', 37)
        add('G3', 18)
        break
      case 'ice':
        add('G3', -103)
        add('G2', -65)
        tie('L45')
        advance(178)
        restore('L65')
        break
      case 'eastlake':
        tie('L714')
        add('G1', 36)
        break
      case 'twin':
        add('G1', 60)
        advance(85)
        acknowledge()
        add('G5', 59)
        add('G4', 37)
        break
      default:
        throw Error('缺少专属教学路径')
    }
  } else if (r?.kind === 'restore') {
    advance(scenario.events[0].at)
    acknowledge()
    advance(scenario.events.find((e) => e.type === 'repair' && e.target === prefix + r.line)!.at)
    restore(r.line)
  } else if (r?.kind === 'transfer') {
    advance(25)
    close(r.tie + ':T')
    advance(28)
    if (desk === 'ridge') {
      add('G3', -89)
      add('G2', -55)
      advance(72)
    }
    for (const end of [':T', ':F']) {
      command(
        { kind: 'switch', target: prefix + r.line + end, closed: false },
        '已核对转供通道，按票退出检修线路'
      )
      advance(ep.s.t + 2)
    }
  } else if (r?.kind === 'support') {
    advance(scenario.events[0].at)
    acknowledge()
    const backup: Record<string, string> = {
      harbor: 'G3',
      valley: 'G2',
      plains: 'G2',
      metro: 'G3',
      works: 'G1',
      isles: 'G2',
      ridge: 'G1',
      flex: 'G1',
    }
    add(backup[desk], r.gain + (desk === 'isles' ? 0.5 : 2))
  } else if (r?.kind === 'pair') {
    advance(scenario.events[0].at)
    const weights = Object.fromEntries(r.units.map((id) => [prefix + id, 1]))
    const total = r.units.reduce((s, id) => s + ep.grid.initial.output[prefix + id], 0)
    command(
      { kind: 'agc', target: 'AGC', weights, enabled: true, mw: Math.round(total + r.gain * multiplier) },
      '双机共同跟踪新功率计划'
    )
  } else if (course.startsWith('peak-')) {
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
          { kind: 'agc', target: 'AGC', weights: { G1: 0.6, G2: 0.4 }, enabled: true, mw: 472 * multiplier },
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
        if (scenario.authority.joint) {
          // Clearing a trunk overload alone still leaves low voltage on the
          // long urban feeders. Let the hydro unit respond before regulating it.
          advance(ep.s.t + 2)
          command({ kind: 'voltage', target: prefix + 'G1', pu: 1.04 }, '核对机组无功裕度和馈线末端电压')
        } else unit('G2', 274)
        advance(ep.s.t + 30)
        if (course === 'outage' && scenario.authority.joint) {
          // Only the repair event authorizes returning the protected line.
          advance(175)
          restore('L24')
        }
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
        unit('G3', scenario.authority.joint ? 179 : 168)
        if (scenario.authority.joint) unit('G1', 250)
        advance(85)
        acknowledge()
        advance(200)
        if (scenario.authority.joint) unit('G2', 205)
        break
      case 'storm': {
        // The storm can hit either corridor pair, at different instants.
        // Follow the observed common-cause trip and release order.
        const damage = scenario.events.filter((e) => e.block !== secondBlock && e.type === 'trip')
        if (damage.length) {
          advance(damage[0].at)
          acknowledge()
          close('L58:T')
          advance(ep.s.t + 2)
          // With both northern exits open, west-side output would otherwise
          // concentrate on L24 until repair. Use spare interchange headroom.
          const north = damage.some((d) => d.target === prefix + 'L13')
          // An eastern exit fault strands the wind plant behind L36. The
          // alternative path needs a lower injection until L65 returns.
          // The joint desk also has a metered 340 MW import limit. Retain
          // local generation, taking account of the direction of the outage.
          const [hydro, thermal] = north
            ? [72, scenario.authority.joint ? 219 : 214]
            : scenario.authority.joint
              ? [155, 251]
              : [115, 260]
          unit('G1', hydro)
          unit('G3', north ? 179 : 70)
          unit('G2', thermal)
          for (const event of scenario.events) {
            if (event.type === 'repair' && damage.some((d) => d.target === event.target)) {
              advance(event.at)
              restore(event.target)
            }
          }
        } else {
          advance(scenario.events.find((e) => e.type === 'derate')!.at)
          acknowledge()
          add('G1', 22)
        }
        break
      }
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
  if (course === '--verify' || course === '--joint') {
    const joint = course === '--joint'
    const available = joint
      ? catalog.filter((c) => c.model !== 'union' && c.models.includes('union')).map((c) => c.id)
      : courses
    const subset = new Set(process.argv.slice(3))
    const selected = subset.size ? available.filter((id) => subset.has(id)) : available
    if (subset.size) assert.equal(selected.length, subset.size, 'Unknown or incompatible course selected')
    const results = selected.map((id) => {
      console.error('Verifying ' + id)
      const ep = drill(id, joint ? 'union' : undefined)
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
        voltageSeconds: r.metrics.voltage,
        dutyRisk: r.mission.dutyRisk,
        decision: r.mission?.budget,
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
