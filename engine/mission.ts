import type { Episode, Frame } from './episode'
import { difficulty, secondBlock } from './difficulty'
import { objective } from './objective'
import { checkpoints, stamp, type Stamp } from './checkpoints'

// Practice milestones only consume the observations at or before the displayed version.
// They have no authority over the physical simulation, compliance findings or exam marks.
export const challenge = { hold: 30, response: 60, loadGain: 0.04, version: 'practice-3' }
export function changed(f: Frame, prev: Frame) {
  for (const l of f.log) {
    const a = l.receipt
    if (!a || a.status !== 'executed') continue
    const i = a.command.intent
    if (i.kind === 'switch') return true
    if (i.kind === 'voltage') {
      const u = prev.m.units.find((g) => g.id === i.target)
      if (u && Math.abs((u.voltageTarget ?? u.vm) - i.pu) > 1e-8) return true
    }
    if (i.kind === 'generator' || i.kind === 'dc') {
      const asset =
        i.kind === 'generator'
          ? prev.m.units.find((u) => u.id === i.target)
          : prev.m.dc.find((d) => d.id === i.target)
      if (asset && Math.abs(i.mw - asset.target) > 0.01) return true
    }
    if (i.kind === 'agc' && i.enabled && Math.abs(f.s.agc.tracking ?? 0) > 0.01) return true
  }
  return false
}
export type MissionInput = Pick<Episode, 'scenario' | 'frames' | 's' | 'exam' | 'grid'>
type Violation = Stamp & { rule: { id: string; title: string } }

export function mission(ep: MissionInput, v = ep.s.v, violation?: Violation | boolean) {
  const ruleViolation = !!violation
  if (ep.exam || ep.scenario.source === '教员编排' || ep.scenario.source === '自主编排') return undefined
  const { frames } = ep
  const f = frames[v]
  const training = ep.scenario.training ?? difficulty(ep.scenario.course)
  const extra =
    training.tier === 'expert'
      ? ep.scenario.events.find((e) => e.type === 'trip' && e.block === secondBlock)
      : undefined
  let extraStart: Stamp | undefined, extraAck: Stamp | undefined, restored: Stamp | undefined
  let secondaryLive = false,
    extraMissed = false
  const course = ep.scenario.course.id,
    task = objective(ep),
    milestones = checkpoints(ep.scenario, task),
    isLoad = !!task?.target,
    rubric = ep.scenario.rubric,
    sequence = course === 'sequence' || rubric?.kind === 'restore',
    pre = ep.scenario.authority?.prefix ?? '',
    lineId = pre + (rubric?.kind === 'restore' ? rubric.line : 'L24'),
    transfer = rubric?.kind === 'transfer' ? rubric : undefined,
    pair = rubric?.kind === 'pair'
  const closed = (frame: Frame, id: string) => {
    const e = frame.m.network.edges.find((e) => e.id === pre + id)
    return e && !e.unavailable && e.positions.every(Boolean)
  }
  const targetGain = task?.target ?? 0
  let first: Stamp | undefined,
    response: Stamp | undefined,
    dispatched: Stamp | undefined,
    stable: Stamp | undefined
  const incident = rubric?.kind === 'incident' ? rubric : undefined
  // A combined lesson has its own follow-up. The optional expert line trip is
  // independent. Never send either event's time or location before it occurs.
  const follow =
    rubric?.kind === 'regional' && rubric.followUp
      ? ep.scenario.events.filter(
          (e) => e.block !== secondBlock && (e.type === 'trip' || e.type === 'derate')
        )[1]
      : undefined
  let followStart: Stamp | undefined,
    followAck: Stamp | undefined,
    followMissed = false
  const dutyLimit =
    !incident && ep.scenario.training?.version === 'practice-tier-2' ? training.riskSeconds : undefined
  let riskBegan: Stamp | undefined, overBudget: Stamp | undefined
  let riskExceeded: Stamp | undefined, ordersExceeded: Stamp | undefined
  let missedFirst: Stamp | undefined, missedFollow: Stamp | undefined, missedRepeat: Stamp | undefined
  let interrupted: Stamp | undefined, unknown: Stamp | undefined
  const hazard = (frame: Frame) => {
    const m = frame.m.summary
    return !!(
      (m.valid &&
        (m.hot ||
          m.voltageCount ||
          m.exchangeExceeded ||
          m.reserveLow ||
          Math.abs(frame.s.agc.shortfall) >= 1e-5)) ||
      m.unserved > 0
    )
  }
  let used = 0,
    exposure = 0,
    exposed = dutyLimit != null && hazard(frames[0])
  if (exposed) riskBegan = stamp(frames[0])
  let ordered = 0
  let firstAlarm = '',
    firstDevice = '',
    unresolved = false,
    invalid = false
  for (let j = 1; j <= v; j++) {
    const frame = frames[j],
      m = frame.m.summary,
      s = frame.s

    // Charge each affected interval once, regardless of how many simultaneous
    // violations it contains. Replaying an earlier version cannot see later use.
    if (exposed) exposure += s.t - frames[j - 1].s.t
    if (dutyLimit != null) {
      if (exposure > dutyLimit && !overBudget) overBudget = stamp(frame)
      exposed = hazard(frame)
      if (exposed && !riskBegan) riskBegan = stamp(frame)
    }
    for (const { receipt } of frame.log)
      if (
        receipt &&
        (receipt.status === 'executed' || receipt.status === 'failed') &&
        receipt.command.intent.kind !== 'ack'
      )
        used++
    if (incident && exposure > incident.riskSeconds && !riskExceeded) riskExceeded = stamp(frame)
    if (training.orders != null && used > training.orders && !ordersExceeded) ordersExceeded = stamp(frame)
    const disturbance = frame.log.find((l) => l.kind === 'disturbance')
    if (!first && disturbance) {
      first = stamp(frame)
      const alarm = s.alarms.find((a) => a.target === disturbance.target && a.origin === j)
      firstAlarm = alarm?.id ?? ''
      firstDevice = disturbance.target
    }
    if (follow && !followAck && !followMissed) {
      if (!followStart && disturbance?.target === follow.target && s.t === follow.at)
        followStart = stamp(frame)
      if (followStart) {
        const alarm = s.alarms.find(
          (a) => a.origin === followStart!.v && a.id === follow.type + ':' + follow.target
        )
        if (alarm?.acked != null && alarm.acked - followStart.t <= training.response) followAck = stamp(frame)
        else if (!alarm || s.t > followStart.t + training.response) followMissed = true
      }
    }
    if (extra) {
      if (!extraStart && disturbance && extra.at === s.t && extra.target === disturbance.target)
        extraStart = stamp(frame)
      if (extraStart) {
        const repeat = s.alarms.find((a) => a.origin === extraStart!.v && a.id === 'trip:' + extra.target)
        if (!extraAck && !extraMissed) {
          if (repeat?.acked != null && repeat.acked - extraStart.t <= training.response)
            extraAck = stamp(frame)
          else if (!repeat || s.t > extraStart.t + training.response) extraMissed = true
        }
        const edge = frame.m.network.edges.find((e) => e.id === extra.target)
        secondaryLive = !!edge && !edge.unavailable && edge.positions.every(Boolean)
        if (secondaryLive && !restored) restored = stamp(frame)
      }
    }
    if (followMissed && !missedFollow) missedFollow = stamp(frame)
    if (extraMissed && !missedRepeat) missedRepeat = stamp(frame)
    if (!m.valid || m.unknown > 0 || m.unverified) {
      invalid = true
      unknown ??= stamp(frame)
    }
    if (!dispatched && (first || isLoad) && changed(frame, frames[j - 1])) dispatched = stamp(frame)
    if (!first) continue
    const gain = task?.delta(frame) ?? 0
    const a = s.alarms.find((a) => a.id === firstAlarm && a.origin === first!.v)
    if (!response) {
      if (
        transfer
          ? !!dispatched && closed(frame, transfer.tie) && closed(frame, transfer.line)
          : pair
            ? !!dispatched && task?.met(frame)
            : isLoad
              ? !!dispatched && gain >= targetGain
              : a?.acked != null && a.acked - first.t <= training.response
      )
        response = stamp(frame)
      else if (!transfer && !pair && !isLoad && (!a || s.t > first.t + training.response)) unresolved = true
    }
    if (unresolved && !missedFirst) missedFirst = stamp(frame)
    if (sequence)
      for (const log of frame.log) {
        const receipt = log.receipt
        if (receipt?.status !== 'executed') continue
        const c = receipt.command,
          i = c.intent
        if (i.kind !== 'switch' || !i.target.startsWith(lineId + ':')) continue
        if (!response || !c.ticket.trim() || !c.reason.trim() || !i.closed) ordered = 0
        else if (i.target === lineId + ':F') ordered = 1
        else if (ordered === 1) ordered = 2
      }
    const line = sequence && frame.m.network.edges.find((e) => e.id === lineId)
    const live =
      (!follow || !!followStart) &&
      (!extraStart || secondaryLive) &&
      (!transfer || response) &&
      (!sequence || (ordered === 2 && line && !line.unavailable && line.positions.every(Boolean)))
    const withinLimits =
      m.valid &&
      !m.hot &&
      !m.voltageCount &&
      !m.exchangeExceeded &&
      !m.reserveLow &&
      !m.unserved &&
      !m.unknown &&
      !m.unverified &&
      Math.abs(s.agc.shortfall) < 1e-5
    // A telemetry gap interrupts the verified hold. It does not, by itself,
    // constitute a physical outage or spend the challenge's risk allowance.
    const safe = withinLimits && !Object.values(s.physical.missing).some(Boolean)
    const targetMissed = task && !task.met(frame)
    if (incident) exposed = !withinLimits || !!targetMissed
    if (!dispatched || !live || !safe || s.pending.length || targetMissed) {
      if (stable) interrupted = stamp(frame)
      stable = undefined
    } else if (!stable) stable = stamp(frame)
    if (dispatched) milestones.verify(frame, ordered, safe, !!stable && s.t - stable.t >= training.hold)
  }
  const m = f.m.summary
  const hold = stable ? f.s.t - stable.t : 0
  const met = hold >= training.hold
  const complete = f.s.t === ep.scenario.config.duration && f.s.phase === 'truncated'
  const spent =
    !!overBudget ||
    (!!incident && exposure > incident.riskSeconds) ||
    (training.orders != null && used > training.orders)
  const followUp =
    followStart && follow
      ? {
          id: follow.target,
          name: ep.grid.name(follow.target),
          due: followStart.t + training.response,
          confirmed: !!followAck,
          missed: followMissed,
        }
      : undefined
  const aftershock =
    extraStart && extra
      ? {
          id: extra.target,
          name: ep.grid.name(extra.target),
          t: extraStart.t,
          due: extraStart.t + training.response,
          confirmed: !!extraAck,
          missed: extraMissed,
          inService: secondaryLive,
        }
      : undefined
  const full = !!(
    met &&
    response &&
    complete &&
    !invalid &&
    !ruleViolation &&
    !spent &&
    (!follow || !!followAck) &&
    (!extra || (extraAck && secondaryLive)) &&
    ep.scenario.rules.length
  )
  const current = f.s.alarms.find((a) => a.id === firstAlarm && a.origin === first?.v)
  const risk = f.s.alarms.find((a) =>
    /^(heat|loss|voltage|section|quality|exchange|qexchange|reserve|agc|island|solver)/.test(a.id)
  )
  let focus: string | undefined
  let hint = ep.scenario.course.goal
  if (first) {
    if (!response && current && current.acked === null && !unresolved) {
      hint = '确认首个扰动告警 · 剩余 ' + Math.max(0, training.response - (f.s.t - first.t)) + ' 秒'
      focus = firstDevice
    } else if (followUp && !followAck && !followMissed) {
      hint = '确认后续扰动 · ' + followUp.name + ' · 剩余 ' + Math.max(0, followUp.due - f.s.t) + ' 秒'
      focus = followUp.id
    } else if (aftershock && !aftershock.inService) {
      hint = aftershock.name + ' · 核查告警、闭锁与两端状态'
      focus = aftershock.id
    } else if (!m.valid || m.unknown || m.unverified) {
      hint = '供电结果待核，检查求解和孤岛状态'
      focus = risk?.target
    } else if (m.unserved > 0) {
      hint = '核对失供区域，优先恢复重要负荷'
      focus = f.s.alarms.find((a) => a.id.startsWith('loss:'))?.target
    } else if (risk) {
      hint = risk.text
      focus = risk.target
    } else if (isLoad && !response) {
      hint = '本地机组出力较初态增加 ' + targetGain.toFixed(1) + ' MW'
      focus = 'AGC'
    } else if (transfer && (!response || !closed(f, transfer.tie))) {
      hint = '先确保原线路在运，再接通' + ep.grid.name(pre + transfer.tie)
      focus = pre + transfer.tie
    } else if (transfer && task && !task.met(f)) {
      hint = '转供已就绪，按票断开' + ep.grid.name(pre + transfer.line) + '两端'
      focus = pre + transfer.line
    } else if (task && !task.met(f)) {
      hint = task.description
      focus = task.focus
    } else if (sequence && !stable) {
      hint = '核验闭锁、操作票和两端分合位'
      focus = lineId
    } else if (!dispatched) {
      hint = '处置工况变化，核实调度操作效果'
    } else if (follow && !followStart) {
      hint = '本阶段处置完成，继续监视后续扰动'
    } else if (met) {
      hint = complete ? '本班已结束 · 查看练习成果' : '主网已复稳，继续监视至交班'
    } else if (stable) {
      hint = '连续复稳 ' + hold + ' / ' + training.hold + ' 秒'
    } else if (f.s.pending.length) {
      hint = '指令待执行，关注生效时刻'
    }
  }
  const items = [
    {
      title: transfer ? '备用就绪' : pair ? '投入双机' : isLoad ? '跟上晚峰' : '及时响应',
      description: transfer
        ? '负荷回落后，保持检修线路投入，先接通' + ep.grid.name(pre + transfer.tie) + '。'
        : pair
          ? '负荷变化后仅投入两台指定机组，跟踪计划值，合计偏差不超过 0.5 MW。'
          : isLoad
            ? '负荷扰动后，本地机组实际合计出力较初态增加至少 ' + targetGain.toFixed(1) + ' MW。'
            : '首个扰动告警出现后 ' + training.response + ' 秒内完成确认。',
      done: !!response,
      missed: !response && unresolved,
      anchor: response,
    },
    {
      title: sequence ? '顺序复电' : task && !isLoad ? task.title : '持续复稳',
      description:
        (sequence
          ? '确认告警，填写票号和理由，按首端、末端次序恢复' + ep.grid.name(lineId) + '。'
          : task
            ? task.description + '。'
            : '完成有效调度。') +
        '保持全网供电且已建模指标无越限 ' +
        training.hold +
        ' 秒。',
      done: met,
      missed: false,
      anchor: met ? stable : undefined,
    },
    {
      title: incident ? '守住全班' : '守到交班',
      description:
        (incident
          ? '风险累计不超过 ' + incident.riskSeconds + ' 秒，处置不超过 ' + incident.orders + ' 令。'
          : dutyLimit != null
            ? '整班风险累计不超过 ' + dutyLimit + ' 秒。'
            : '') +
        (follow ? '后续扰动也需在 ' + training.response + ' 秒内确认。' : '') +
        '值守至到时，保有前两项成果，无求解或供电未知区间，且没有确认的教学违规。',
      done: full,
      missed: invalid || ruleViolation || spent || extraMissed || followMissed,
      anchor: full ? stamp(f) : undefined,
    },
  ]
  const progress = milestones.finish(f, response, unresolved, dispatched, training.hold, full, complete)
  if (follow) {
    progress.list.splice(2, 0, {
      id: 'follow-ack',
      title: '后续扰动 ' + training.response + ' 秒内确认',
      live: !!followAck,
      missed: followMissed,
      anchor: followAck,
      reading: followUp?.name,
    })
    if (followAck) progress.reached++
  }
  if (extra) {
    progress.list.splice(
      -3,
      0,
      {
        id: 'repeat-ack',
        title: '二次跳闸 ' + training.response + ' 秒内确认',
        live: !!extraAck,
        missed: extraMissed,
        anchor: extraAck,
      },
      {
        id: 'repeat-service',
        title: '恢复二次跳闸通道',
        live: secondaryLive,
        anchor: restored,
        reading: aftershock?.name,
      }
    )
    progress.reached += Number(!!extraAck) + Number(!!restored)
    if (restored && !secondaryLive) progress.lost++
  }
  return {
    version: dutyLimit != null ? 'practice-4' : challenge.version,
    dutyRisk: dutyLimit != null ? { exposure, limit: dutyLimit, exposed, riskBegan, overBudget } : undefined,
    // Evidence for the player, derived from this frame prefix. Never persisted
    // in an episode or used to award a star.
    handover: {
      elapsed: f.s.t,
      duration: ep.scenario.config.duration,
      early: f.s.phase === 'finished',
      pending: f.s.pending.length,
      holding: !!stable,
      interrupted,
      missedFirst: response ? undefined : missedFirst,
      missedFollow,
      missedRepeat,
      riskExceeded: overBudget ?? riskExceeded,
      ordersExceeded,
      unknown,
      ruleViolation,
      violation:
        typeof violation === 'object'
          ? {
              t: violation.t,
              v: violation.v,
              id: violation.rule.id,
              title: violation.rule.title,
            }
          : undefined,
      rules: ep.scenario.rules.filter((r) => r.condition !== 'manual').map(({ id, text }) => ({ id, text })),
      noRules: !ep.scenario.rules.length,
    },
    training,
    followUp,
    used,
    spent,
    aftershock,
    progress,
    budget: incident
      ? { exposure, used, exposed, spent, riskSeconds: incident.riskSeconds, orders: incident.orders }
      : undefined,
    detail: task
      ? {
          title: task.title,
          description: task.description,
          reading: task.reading(f),
          met: !!first && (!transfer || !!response) && (!sequence || ordered === 2) && task.met(f),
          focus: task.focus,
        }
      : undefined,
    items,
    stars: items.filter((i) => i.done).length,
    first,
    hold,
    required: training.hold,
    dispatched,
    hint,
    focus,
    complete,
  }
}
export type Mission = NonNullable<ReturnType<typeof mission>>
