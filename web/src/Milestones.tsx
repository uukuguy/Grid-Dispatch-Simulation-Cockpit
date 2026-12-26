import './progress.css'
import { tierNames } from '../../engine/difficulty'
import {
  Check,
  RotateCcw,
  Circle,
  Minus,
  Star,
  Flag,
  ArrowUpRight,
  Timer,
  BadgeCheck,
  Play,
  Trophy,
} from 'lucide-react'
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

export function StageCount({ goal }: { goal: Mission }) {
  const { reached, list, lost } = goal.progress
  return (
    <span
      className={'stageCount' + (lost ? ' slipped' : '')}
      aria-label={
        '已达成 ' + reached + ' / ' + list.length + ' 项' + (lost ? '，其中 ' + lost + ' 项待恢复' : '')
      }
      title={lost ? lost + ' 项已达成后回落' : '阶段目标'}
    >
      {lost > 0 && <RotateCcw size={12} />}
      <b>{reached}</b>/{list.length}
    </span>
  )
}

function Checkpoints({ goal, seek }: { goal: Mission; seek?: (v: number) => void }) {
  const { list, lost, gap } = goal.progress
  return (
    <section className="objectives" aria-label="阶段目标">
      <div className="phaseHead">
        <strong>
          阶段目标 <StageCount goal={goal} />
        </strong>
        <small>
          {gap
            ? '遥测中断 · 复稳重新计时'
            : lost
              ? lost + ' 项回落，需重新满足'
              : seek
                ? '点击时间回放首次达成'
                : '记录首次达成时间'}
        </small>
      </div>
      <div className="phaseBar" aria-hidden="true">
        {list.map((p) => (
          <i key={p.id} data-state={p.live ? 'live' : p.anchor ? 'lost' : p.missed ? 'missed' : 'pending'} />
        ))}
      </div>
      <ol>
        {list.map((p) => {
          const state = p.live ? 'live' : p.anchor ? 'lost' : p.missed ? 'missed' : 'pending'
          const Icon = p.live ? Check : p.anchor ? RotateCcw : p.missed ? Minus : Circle
          const lapse = gap ? '待复核' : p.id === 'hold' ? '中断' : '回落'
          const label = p.live ? '达成' : p.anchor ? lapse : p.missed ? '错过' : '未完成'
          return (
            <li key={p.id} data-state={state}>
              <Icon size={15} aria-label={label} />
              <span>
                {p.title}
                {p.reading && p.reading !== p.title && !p.reading.startsWith(p.title + ' ') ? (
                  <small>{p.reading}</small>
                ) : null}
              </span>
              {p.anchor ? (
                <>
                  {!p.live && <em>{lapse}</em>}
                  {seek ? (
                    <button title={'回放首次达成 · ' + p.title} onClick={() => seek(p.anchor!.v)}>
                      {time(p.anchor.t)}
                      <Play size={12} />
                    </button>
                  ) : (
                    <time>{time(p.anchor.t)}</time>
                  )}
                </>
              ) : (
                <em>{p.missed ? '已错过' : seek ? '未达成' : '待核实'}</em>
              )}
            </li>
          )
        })}
      </ol>
      <small>按实际回报记录。首次达成会保留，交班星以交班时状态为准。</small>
    </section>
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
      <div className="stageRules">
        <strong>{tierNames[goal.training.tier]}档</strong> · 连续复稳 {goal.required} 秒
        {goal.training.tier === 'expert' && (
          <>
            {' '}
            · 另有跳闸伴随短时遥测中断。{goal.training.response}{' '}
            秒内确认二次跳闸并在交班前恢复通道，留足复稳时间。
            {goal.aftershock && (
              <div>
                <b>{goal.aftershock.name}</b> ·{' '}
                {goal.aftershock.confirmed ? '已确认' : goal.aftershock.missed ? '未及时确认' : '待确认'} ·{' '}
                {goal.aftershock.inService ? '在运' : '未复役'}
              </div>
            )}
            {!goal.budget && (
              <div>
                处置用令{' '}
                <b>
                  {goal.used} / {goal.training.orders}
                </b>{' '}
                · 执行及执行失败都计入，确认告警和推演不计。
              </div>
            )}
          </>
        )}
      </div>
      {goal.followUp && (
        <div className="riskRules">
          后续扰动 · {goal.followUp.name} ·{' '}
          {goal.followUp.confirmed ? '已确认' : goal.followUp.missed ? '未及时确认' : '待确认'}
        </div>
      )}
      {goal.dutyRisk && (
        <div className="riskRules">
          <b className={goal.dutyRisk.overBudget || goal.dutyRisk.exposed ? 'amber' : ''}>
            整班风险 {goal.dutyRisk.exposure} / {goal.dutyRisk.limit} 秒
          </b>
          <p>
            失供、热过载、电压或交换越限、备用不足和调节缺额按仿真秒累计，同时发生只计一次。仅缺测会中断复稳计时。
          </p>
          {goal.dutyRisk.overBudget && <p className="amber">超过时限，无法获得交班星。其余目标仍可继续。</p>}
          {seek && goal.dutyRisk.riskBegan && (
            <button className="secondary" onClick={() => seek(goal.dutyRisk!.riskBegan!.v)}>
              回放首次风险
            </button>
          )}
          {seek && goal.dutyRisk.overBudget && (
            <button className="secondary" onClick={() => seek(goal.dutyRisk!.overBudget!.v)}>
              回放超时帧
            </button>
          )}
        </div>
      )}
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
      <Checkpoints goal={goal} seek={seek} />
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
    goal.followUp &&
      !goal.followUp.confirmed &&
      '后续扰动 · ' +
        goal.followUp.name +
        (goal.followUp.missed
          ? ' · 已逾时'
          : ' · 确认剩 ' + Math.max(0, goal.followUp.due - o.measuredAt) + ' 秒'),
    goal.dutyRisk &&
      (goal.dutyRisk.exposed || goal.dutyRisk.overBudget) &&
      (goal.dutyRisk.overBudget ? '风险超时 ' : '风险 ') +
        goal.dutyRisk.exposure +
        '/' +
        goal.dutyRisk.limit +
        's',
    goal.aftershock &&
      !goal.aftershock.inService &&
      '二次跳闸 · ' +
        goal.aftershock.name +
        (goal.aftershock.confirmed
          ? ''
          : goal.aftershock.missed
            ? ' · 已逾时'
            : ' · 确认剩 ' + Math.max(0, goal.aftershock.due - o.measuredAt) + ' 秒'),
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
      : goal.progress.gap
        ? '遥测缺失 · 复稳计时中断'
        : goal.progress.lost && !goal.hold
          ? '目标回落 · ' + goal.progress.list.find((p) => p.anchor && !p.live)?.title
          : (goal.budget || goal.dispatched) && goal.detail && !goal.detail.met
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
      <StageCount goal={goal} />
      <span>{line}</span>
      <ArrowUpRight />
    </button>
  )
}
