import { mission, changed } from './mission'
import { safetyPenalties } from './scoring'
import { publicProfile } from './model'
import type { Episode, Frame } from './episode'
import type { Scenario } from './scenario'
import type { Receipt } from './commands'

export const notAssessed = [
  '频率与 ACE',
  '暂态稳定',
  '同期条件',
  '短路电流',
  '继电保护配合',
  'N-1 安全性',
  '正式合规认证',
]
type Rule = Scenario['rules'][number]
export type Verdict = '符合' | '不符合' | '不适用' | '无法判定'
export type Finding = {
  rule: Rule
  verdict: Verdict
  t: number
  v: number
  target: string
  evidence: string
  command?: string
  attempt: boolean
}
export type Review = {
  v: number
  ruleId: string
  original: Verdict
  decision: Verdict
  reviewer: string
  at: string
  reason: string
}
// A live/replay check must never peek at a later acknowledgement or at the
// eventual end of the shift. A command can still be issued on the deadline.
export function findings(ep: Episode, asOf?: number) {
  const frames = asOf == null ? ep.frames : ep.frames.slice(0, asOf + 1)
  const current = frames[frames.length - 1]
  const reviewing = asOf == null || ['finished', 'truncated'].includes(current.s.phase)
  const list: Finding[] = []
  for (const rule of ep.scenario.rules) {
    const before = list.length
    function add(f: Frame, verdict: Verdict, evidence: string, target = 'SYSTEM', a?: Receipt) {
      list.push({
        rule,
        verdict,
        t: f.s.t,
        v: f.s.v,
        target,
        evidence,
        command: a?.command.id,
        attempt: !!a && a.status !== 'executed',
      })
    }
    if (rule.condition === 'manual') add(current, '无法判定', '未采集口头复诵，需人工复核')
    for (const [n, f] of frames.entries()) {
      const prev = frames[n - 1]
      for (const l of f.log) {
        if (
          rule.condition === 'ack' &&
          l.kind === 'alarm' &&
          f.s.alarms.some((a) => a.id === 'trip:' + l.target) &&
          ep.grid.edge(l.target)?.kind === 'line'
        ) {
          const due = l.t + (rule.seconds ?? 60)
          let ack: number | null = null,
            ref: Receipt | undefined
          for (let j = n + 1; j < frames.length; j++) {
            const a = frames[j].s.alarms.find((a) => a.id === 'trip:' + l.target && a.origin === n)
            if (!a) break
            if (a.acked !== null) {
              ack = a.acked
              ref = frames[j].log.find((x) => x.receipt)?.receipt
              break
            }
          }
          const verdict =
            ack !== null
              ? ack <= due
                ? '符合'
                : '不符合'
              : current.s.t < due || (!reviewing && current.s.t === due)
                ? '无法判定'
                : '不符合'
          add(
            f,
            verdict,
            ep.grid.name(l.target) +
              ' · ' +
              (ack === null ? '无确认记录，截止 ' + due + ' s' : '响应耗时 ' + (ack - l.t) + ' s'),
            l.target,
            ref
          )
        }
        const a = l.receipt
        if (!a || a.status === 'pending') continue
        const c = a.command,
          i = c.intent
        if (rule.condition === 'lock' && /闭锁|挂牌|故障未释放|远方控制不可用|禁止并列/.test(a.message))
          add(f, '不符合', '操作尝试被阻止 · ' + a.message, i.target, a)
        if (i.kind !== 'switch' || a.status !== 'executed') continue
        if (rule.condition === 'ticket')
          add(
            f,
            c.reason.trim() && c.ticket.trim() ? '符合' : '不符合',
            '票号 ' + (c.ticket.trim() || '未填写') + ' · 理由 ' + (c.reason.trim() || '未填写'),
            i.target,
            a
          )
        if (rule.condition === 'sequence' && i.closed && i.target.endsWith(':T')) {
          const open = prev.s.physical.opened[i.target.replace(':T', ':F')]
          add(
            f,
            open ? '不符合' : '符合',
            '末端合闸前首端位置为' + (open ? '分' : '合') + ' · v' + prev.s.v,
            i.target,
            a
          )
        }
      }
    }
    if (list.length === before) add(current, '不适用', '本次演练未触发该条款')
  }
  return list
}
const score = (v: number) => Math.min(100, Math.max(0, Math.round(v)))
const first = (a: number | null, b: number) => a ?? b
export function evaluate(ep: Episode, reviews: Review[] = []) {
  const sc = ep.scenario,
    cfg = sc.config.scoring,
    last = ep.current
  const conditions = findings(ep)
  let ens = 0,
    importantEns = 0,
    unknownSeconds = 0,
    thermal = 0,
    voltage = 0,
    exchange = 0,
    reserve = 0,
    outage = 0,
    agc = 0,
    initialLoss = 0,
    expanded = 0,
    missingSeconds = 0,
    unknownFrames = 0,
    islandSeconds = 0,
    unverifiedSeconds = 0,
    emergencySeconds = 0
  let heatPenalty = 0,
    voltagePenalty = 0,
    peak = 0,
    worst = 0,
    criticalDuration = 0,
    firstAlert: number | null = null,
    response: number | null = null
  let restored: number | null = null,
    lossBegan: number | null = null
  const windows: { id: string; start: number; end: number; v: number; target: string; name: string }[] = []
  const open = new Map<string, (typeof windows)[number]>()
  const timeline = ep.frames.flatMap((f) => f.log)
  const curve = ep.frames.map((f, i) => {
    const m = f.m.summary,
      t = f.s.t,
      next = ep.frames[i + 1]?.s.t ?? t,
      dt = next - t
    const prior = ep.frames[i - 1]?.m.summary
    const incident = f.log.some((l) => l.kind === 'disturbance')
    const delta = Math.max(0, m.unserved - (prior?.unserved ?? 0))
    if (incident || i === 0) initialLoss += delta
    else if (f.log.some((l) => l.kind === 'device')) expanded += delta
    if (cfg.version === 'training-S1') {
      if (f.s.alarms.length) firstAlert = first(firstAlert, t)
      if (firstAlert !== null && f.log.some((l) => l.receipt?.status === 'executed'))
        response = first(response, t - firstAlert)
    } else {
      if (firstAlert !== null && i && changed(f, ep.frames[i - 1])) response = first(response, t - firstAlert)
      if (f.s.alarms.length) firstAlert = first(firstAlert, t)
    }
    const pending = new Set(open.keys())
    for (const a of f.s.alarms) {
      pending.delete(a.id)
      if (!open.has(a.id)) {
        const interval = { id: a.id, start: t, end: t, v: f.s.v, target: a.target, name: a.text }
        windows.push(interval)
        open.set(a.id, interval)
      }
      open.get(a.id)!.end = next
    }
    for (const id of pending) open.delete(id)
    const gap = !m.valid || m.unknown > 0 || m.unverified > 0
    if (gap) {
      unknownSeconds += dt
      unknownFrames++
    }
    if (f.s.alarms.some((a) => a.id.startsWith('quality:'))) missingSeconds += dt
    if (m.islands) islandSeconds += dt
    if (m.unverified) unverifiedSeconds += dt
    if (m.valid && f.s.alarms.some((a) => a.level === 'critical' && /^(heat|voltage):/.test(a.id)))
      emergencySeconds += dt
    if (m.unserved > 0) {
      lossBegan = first(lossBegan, t)
      restored = null
      outage += dt
      worst = Math.max(worst, m.unserved)
      ens += (m.unserved * dt) / 3600
      importantEns += (m.important * dt) / 3600
      if (m.important > 0) criticalDuration += dt
    } else if (lossBegan !== null && restored === null && m.valid && !m.unknown) restored = t
    if (m.valid) {
      peak = Math.max(peak, m.peak ?? 0)
      if (m.hot) {
        thermal += dt
        heatPenalty += dt * (1 + m.heatExcess / 100)
      }
      if (m.voltageCount) {
        voltage += dt
        voltagePenalty += dt * (1 + m.voltageExcess)
      }
      if (m.exchangeExceeded) exchange += dt
      if (m.reserveLow) reserve += dt
      if (f.s.agc.tracking !== null) agc += (Math.abs(f.s.agc.tracking) * dt) / 3600
    }
    return {
      t,
      v: f.s.v,
      peak: m.peak,
      minV: m.minV,
      unserved: gap ? null : m.unserved,
      knownUnserved: m.unserved,
      unknown: m.unknown,
      demand: m.demand,
      generation: m.generation,
      external: m.external,
      reserve: m.reserve,
      valid: m.valid,
      maxV: m.maxV,
      exchangeViolation: m.exchangeExceeded,
      externalQ: m.externalQ,
      losses: m.losses,
      islands: m.islands,
      unverified: m.unverified,
      agcError: f.s.agc.tracking,
      limitsExceeded: { thermal: m.hot, voltage: m.voltageCount, reserve: m.reserveLow },
      alarmCount: f.s.alarms.length,
      ens,
    }
  })
  const confirmed = conditions.filter((f) => ['符合', '不符合'].includes(f.verdict))
  const violations = confirmed.filter((f) => f.verdict === '不符合')
  const penalties = safetyPenalties({ heatPenalty, voltagePenalty, exchange, reserve, outage }, cfg)
  const safetyPenalty = Object.values(penalties).reduce((sum, n) => sum + n, 0)
  const coverage = ep.s.t ? 1 - unknownSeconds / ep.s.t : 0
  const safety = !coverage || unknownFrames ? null : score(100 * (1 - safetyPenalty))
  const compliance = confirmed.length ? score(100 - violations.length * cfg.rulePoints) : null
  const recovery = !worst || unknownFrames ? null : score(100 * (1 - last.m.summary.unserved / worst))
  const efficiency =
    firstAlert === null || !coverage || unknownFrames
      ? null
      : response === null
        ? ep.s.t - firstAlert < cfg.responseSeconds
          ? null
          : 0
        : score(100 * (1 - response / cfg.responseSeconds))
  const scores = { safety, compliance, recovery, efficiency }
  const suggestions = [
    ...(thermal ? ['优先核对转移潮流，比较备用通道和受端调整方案。'] : []),
    ...(voltage ? ['检查低压区域和机组无功限幅，按时间线确认越限持续区间。'] : []),
    ...(exchange || reserve ? ['关注边界交换与可调备用，提前分配有功爬坡。'] : []),
    ...(violations.length ? ['按证据定位到下令前状态，复查闭锁、告警和操作票。'] : []),
    ...(outage ? ['在同一外生路径分支练习，比较恢复关键负荷所需时间和 ENS。'] : []),
    ...(!confirmed.length ? ['没有足够流程证据，不能据此确认合规。'] : []),
    ...(unknownFrames ? ['存在未验证电气状态，指标仅计已知部分，须人工复核。'] : []),
    ...(missingSeconds ? ['量测曾中断。电气指标使用内核真值，需结合实际可见信息复核操作。'] : []),
  ]
  if (!suggestions.length) suggestions.push('复盘关键动作前后的潮流与备用，并用相同工况比较其他策略。')
  const actions = timeline
    .filter((l) => l.receipt && l.receipt.status !== 'pending')
    .map((l) => {
      const a = l.receipt!,
        intent = a.command.intent
      const before = Math.max(0, l.v - 1)
      const tracking = a.status === 'executed' && ['generator', 'agc', 'dc'].includes(intent.kind)
      let last = l.v
      // A response window is observational, and stops before the next intervention.
      if (tracking) {
        while (last + 1 < ep.frames.length && curve[last + 1].t <= l.t + 15) {
          const next = ep.frames[last + 1]
          if (next.log.some((x) => x.kind === 'disturbance' || x.kind === 'device')) break
          last++
        }
      }
      function power(index: number) {
        const f = ep.frames[index]
        if (intent.kind === 'agc') {
          const units = f.m.units.filter((u) => intent.weights[u.id] > 0)
          return units.length && units.every((u) => u.p !== null) ? units.reduce((v, u) => v + u.p!, 0) : null
        }
        return [...f.m.units, ...f.m.dc].find((u) => u.id === intent.target)?.p ?? null
      }
      return {
        ...a,
        label: l.text,
        before: curve[before],
        after: curve[l.v],
        followUp: tracking ? { state: curve[last], pBefore: power(before), pAfter: power(last) } : undefined,
      }
    })
  return {
    id: ep.id,
    parent: ep.parent,
    mode: sc.opts.mode,
    model: publicProfile(sc.profile),
    modelVersion: sc.model.version,
    snapshot: { name: sc.initial.name, version: sc.initial.version, timestamp: sc.initial.timestamp },
    ruleVersion: sc.config.version,
    course: sc.course,
    source: sc.source,
    solver: sc.solverVersion,
    limits: sc.config.limits,
    scoring: cfg,
    elapsed: ep.s.t,
    note: '已建模安全指标评价 · 合成教学细则，不作正式合规认证',
    status:
      !coverage || !last.m.summary.valid || !!last.m.summary.unverified
        ? '需复核'
        : unknownFrames ||
            missingSeconds ||
            !confirmed.length ||
            conditions.some((f) => f.verdict === '无法判定')
          ? '部分可评价'
          : '可评价',
    scores,
    mission: mission(ep, ep.s.v, violations[0]),
    coverage,
    notAssessed,
    conditions,
    reviews,
    curve,
    windows,
    actions,
    timeline,
    suggestions,
    metrics: {
      ens: unknownFrames ? null : ens,
      importantEns: unknownFrames ? null : importantEns,
      knownEns: ens,
      knownImportantEns: importantEns,
      unknownFrames,
      unknownSeconds,
      missingSeconds,
      islandSeconds,
      unverifiedSeconds,
      emergencySeconds,
      thermal,
      voltage,
      exchange,
      reserve,
      outage,
      agc,
      initialLoss,
      expanded,
      peak,
      worst,
      criticalDuration,
      response,
      restoration: restored !== null && lossBegan !== null ? restored - lossBegan : null,
      heatPenalty,
      voltagePenalty,
    },
  }
}
export type Report = ReturnType<typeof evaluate>
