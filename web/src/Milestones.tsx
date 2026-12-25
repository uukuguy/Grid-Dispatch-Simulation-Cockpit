import { Star, Flag, ArrowUpRight, Timer, BadgeCheck, Play, Trophy } from 'lucide-react'
import type { Mission } from '../../engine/mission'
import { time, num, type Panel } from './ui'
import type { Live } from '../../engine/runtime'
export function Stars({ value }: { value: number }) {
  return (
    <span
      className="practiceStars"
      aria-label={'练习进度 ' + value + ' / 3'}
      title={'练习进度 ' + value + ' / 3'}
    >
      {[1, 2, 3].map((n) => (
        <Star key={n} className={value >= n ? 'lit' : ''} strokeWidth={1.8} />
      ))}
    </span>
  )
}

export function Milestones({ goal, seek }: { goal: Mission; seek?: (v: number) => void }) {
  const icons = [Timer, BadgeCheck, Trophy]
  return (
    <section className={'milestones ' + (goal.stars === 3 ? 'mastered' : '')}>
      <div className="between">
        <strong>
          <Flag size={15} />
          {goal.stars === 3 ? '交班完成 · 三星达成' : seek ? '本次练习成果' : '本班挑战'}
        </strong>
        <Stars value={goal.stars} />
      </div>
      {goal.budget && (
        <div className="riskRules">
          <b className={goal.budget.spent ? 'amber' : 'mint'}>
            风险累计 {goal.budget.exposure} / {goal.budget.riskSeconds} 秒　用令 {goal.budget.used} /{' '}
            {goal.budget.orders}
          </b>
          <p>
            失供、已建模越限、目标未达或调节饱和时累计风险，多项同时发生只计一次。缺测会打断复稳计时。已执行和执行失败的设备指令都计数，确认告警和推演不计入。
          </p>
          {goal.budget.spent && <p className="amber">本局已超出三星限额，仍可继续恢复供电。</p>}
        </div>
      )}
      {goal.items.map((item, n) => {
        const Icon = icons[n]
        const canPlay = !!(seek && item.anchor)
        return (
          <div key={n} className={'goal ' + (item.done ? 'met' : item.missed ? 'missed' : '')}>
            <Icon size={19} />
            <div>
              <b>{item.title}</b>
              <p>{item.description}</p>
              {n === 1 && goal.detail && (
                <div className={'goalReading ' + (goal.detail.met ? 'mint' : '')}>{goal.detail.reading}</div>
              )}
              {n === 1 && !item.done && goal.hold > 0 && (
                <div className="hold">
                  <div>
                    <i style={{ width: Math.min((goal.hold / goal.required) * 100, 100) + '%' }} />
                  </div>
                  {goal.hold} / {goal.required} s
                </div>
              )}
            </div>
            {canPlay ? (
              <button title={'回放 · ' + item.title} onClick={() => seek!(item.anchor!.v)}>
                {time(item.anchor!.t)}
                <Play size={12} />
              </button>
            ) : (
              <small>{item.done ? '已达成' : item.missed ? '未达成' : seek ? '未完成' : '进行中'}</small>
            )}
          </div>
        )
      })}
      <small>星级仅记录练习进展，独立于安全与合规评价。</small>
    </section>
  )
}
// The cockpit reports consequences. Optional coaching stays in the briefing.
export function TaskPrompt({ o, open }: { o: Live; open: (panel: Panel) => void }) {
  const goal = o.mission!
  const s = o.summary
  const risks = [
    (!s.valid || s.unknown > 0 || s.unverified > 0) && '供电待核',
    s.unserved > 0 && '失供 ' + num(s.unserved) + ' MW',
    s.hot > 0 && s.hot + ' 条过载',
    s.voltageCount > 0 && '电压越限 ' + s.voltageCount + ' 处',
    s.reserveLow && '备用不足',
    s.exchangeExceeded && '交换越限',
  ].filter(Boolean)
  const line = goal.complete
    ? '已交班 · 查看复盘'
    : risks.length
      ? risks.join(' · ')
      : goal.budget && goal.detail && !goal.detail.met
        ? goal.detail.reading
        : goal.hold > 0
          ? '连续复稳 ' + Math.min(goal.hold, goal.required) + ' / ' + goal.required + ' 秒'
          : o.course.goal
  return (
    <button
      className={'taskPrompt ' + (risks.length ? 'amber' : goal.hold > 0 ? 'mint' : '')}
      title={line}
      onClick={() => open(goal.complete ? 'report' : 'guide')}
    >
      <span>{line}</span>
      <ArrowUpRight />
    </button>
  )
}
