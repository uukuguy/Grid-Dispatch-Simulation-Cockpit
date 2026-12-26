import type { Mission } from '../../engine/mission'
import type { Stamp } from '../../engine/checkpoints'
import { display } from './i18n/english'
import { locale } from './i18n/locale'

export const specific = (id: string) =>
  id.startsWith('criterion-') || ['first-end', 'both-ends', 'alternate'].includes(id)

// A result always comes from the handover star. Checkpoint anchors record the
// past, including progress that may have lapsed, and scores have their own scale.
export function statusFor(goal: Mission) {
  const h = goal.handover
  const [first, stable, handover] = goal.items
  const end = goal.complete || h.early
  const remaining = Math.max(0, h.duration - h.elapsed)
  const short = Math.max(0, goal.required - goal.hold)
  const risk = goal.budget ?? goal.dutyRisk
  const cap = goal.budget?.riskSeconds ?? goal.dutyRisk?.limit
  const orders = goal.budget?.orders ?? goal.training.orders
  const reasons: { text: string; at?: Stamp }[] = []
  if (h.early) reasons.push({ text: '提前结束，未到自动交班时间' })
  if (h.missedFirst) reasons.push({ text: '首个扰动未按时确认', at: h.missedFirst })
  if (h.missedFollow) reasons.push({ text: '后续扰动未按时确认', at: h.missedFollow })
  if (h.missedRepeat) reasons.push({ text: '二次跳闸未按时确认', at: h.missedRepeat })
  if (h.riskExceeded && risk)
    reasons.push({ text: '风险超时 · ' + risk.exposure + ' / ' + cap + ' s', at: h.riskExceeded })
  if (h.ordersExceeded)
    reasons.push({ text: '用令超限 · ' + goal.used + ' / ' + orders, at: h.ordersExceeded })
  if (h.unknown) reasons.push({ text: '求解或供电状态曾无法核实', at: h.unknown })
  if (h.violation)
    reasons.push({ text: '教学违规 · ' + h.violation.id + ' ' + h.violation.title, at: h.violation })
  else if (h.ruleViolation) reasons.push({ text: '存在已确认的教学违规' })
  if (h.noRules) reasons.push({ text: '缺少教学规则，无法核验交班' })
  if (!end && remaining < short)
    reasons.push({
      text:
        locale() === 'en'
          ? `Need ${short} s of stability with only ${remaining} s left`
          : `复稳还需 ${short} 秒，剩余仅 ${remaining} 秒`,
    })
  const locked = !end && reasons.length > 0
  const state = handover.done
    ? 'cleared'
    : end
      ? 'incomplete'
      : locked
        ? 'locked'
        : first.done && stable.done
          ? 'ready'
          : 'active'
  const steps = goal.progress.list
  const relevant = steps.filter((p) => specific(p.id))
  const target = relevant.find((p) => !p.live)
  const confirm = steps.some((p) => p.id === 'response')
  // For dispatch-based first stars the halfway milestone is not the target.
  const objective =
    !confirm && goal.detail
      ? display(goal.detail.description)
      : relevant.map((p) => display(p.title)).join(' · ')
  // Keep a compact current target on the deck. Several courses use a load,
  // an AGC pair or a transfer for the first star instead of an alarm timer.
  const firstDue =
    confirm && goal.first && !first.done && !first.missed
      ? Math.max(0, goal.first.t + goal.training.response - h.elapsed)
      : undefined
  const waiting = !goal.followUp && steps.some((p) => p.id === 'follow-ack')
  if (end && !handover.done) {
    if (!goal.first) reasons.push({ text: '首个扰动尚未发生' })
    else {
      if (!first.done && !first.missed) reasons.push({ text: '首星未达成 · ' + first.title })
      if (!goal.dispatched) reasons.push({ text: '没有改变工况的有效调度' })
      if (goal.aftershock && !goal.aftershock.inService)
        reasons.push({ text: '二次跳闸通道未恢复', at: steps.find((p) => p.id === 'repeat-service')?.anchor })
      if (target && goal.dispatched) reasons.push({ text: '目标未满足 · ' + target.title })
      if (!stable.done)
        reasons.push({
          text: (h.interrupted ? '复稳曾中断 · ' : '复稳不足 · ') + goal.hold + ' / ' + goal.required + ' s',
          at: h.interrupted,
        })
    }
  }
  return {
    state,
    end,
    remaining,
    short,
    reasons,
    locked,
    relevant,
    objective,
    target,
    confirm,
    firstDue,
    waiting,
    cap,
    risk,
    orders,
  }
}

export function starCaption(goal: Mission, status: ReturnType<typeof statusFor>, compact = false) {
  const { firstDue, confirm } = status
  const item = goal.items[0]
  if (item.missed) return '首警逾时'
  if (!confirm) return item.title
  if (item.done) return '首警已确认'
  if (status.end) return '首警确认'
  if (firstDue === 0) return '确认截止时刻'
  if (firstDue != null) return (locale() === 'en' ? 'Ack ' : '确认剩 ') + firstDue + 's'
  if (locale() === 'en') return (compact ? 'Ack ≤ ' : 'First alarm · ack ≤ ') + goal.training.response + 's'
  return compact ? '首警 ≤ ' + goal.training.response + 's' : '首警后 ' + goal.training.response + ' 秒内确认'
}

export function nextTarget(goal: Mission, status: ReturnType<typeof statusFor>) {
  const { target, waiting, end, firstDue, short } = status
  const h = goal.handover
  if (end) return goal.items[2].done ? '三星通关 · 查看复盘' : '未通关 · 查看原因'
  if (firstDue != null) return starCaption(goal, status)
  if (goal.followUp && !goal.followUp.confirmed && !goal.followUp.missed)
    return '后续扰动 · ' + goal.followUp.name + ' · ' + Math.max(0, goal.followUp.due - h.elapsed) + 's'
  if (goal.aftershock && !goal.aftershock.confirmed && !goal.aftershock.missed)
    return '二次跳闸 · ' + goal.aftershock.name + ' · ' + Math.max(0, goal.aftershock.due - h.elapsed) + 's'
  if (goal.progress.gap) return '遥测缺失 · 复稳计时中断'
  if (goal.aftershock && !goal.aftershock.inService) return '二次跳闸 · ' + goal.aftershock.name + ' · 未复役'
  if (h.pending) return '指令待执行，关注生效时刻'
  if (goal.items[1].done) return status.locked ? '已复稳 · 可继续练习' : '已复稳 · 保持到自动交班'
  if (h.holding) return '连续复稳 ' + goal.hold + ' / ' + goal.required + ' s'
  if (waiting && goal.dispatched && !target) return '本阶段处置完成，继续监视后续扰动'
  if (target) return (target.anchor ? '目标回落 · ' : '') + target.title
  if (goal.first && !goal.dispatched) return '尚无有效调度变更'
  if (short && goal.dispatched) return '核对供电、越限与调节缺额'
  return goal.items[0].title
}

export function resultTitle(goal: Mission) {
  if (goal.items[2].done) return '已通关'
  if (goal.handover.early) return '未通关 · 提前结束'
  return '未通关 · 已到时'
}

export function heldTime(goal: Mission) {
  const value = Math.min(goal.hold, goal.required)
  return display('复稳') + ' ' + value + '/' + goal.required + 's'
}
