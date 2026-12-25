import { Star, Flag, ArrowUpRight, Timer, BadgeCheck, Play, Trophy } from 'lucide-react'
import type { Mission } from '../../engine/mission'
import { time } from './ui'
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
export function TaskPrompt({ goal, select }: { goal: Mission; select: (id: string) => void }) {
  if (!goal.focus) return <p className={goal.items[1].done ? 'mint' : ''}>{goal.hint}</p>
  return (
    <button className="taskPrompt" onClick={() => select(goal.focus!)} title={goal.hint}>
      <span>{goal.hint}</span>
      <ArrowUpRight />
    </button>
  )
}
