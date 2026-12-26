import { ChevronRight, Play, Star, Trophy, Flag, CircleAlert, ArrowUpRight } from 'lucide-react'
import type { Mission } from '../../engine/mission'
import presets from '../../data/rules.json'
import { display } from './i18n/english'
import { locale } from './i18n/locale'
import { heldTime, nextTarget, resultTitle, starCaption, statusFor } from './missionStatus'
import { time, type Panel } from './ui'
import './winConditions.css'

const presetRules = presets.filter((r) => r.condition !== 'manual')
export function WinRule({ rules = presetRules }: { rules?: Mission['handover']['rules'] }) {
  return (
    <div className="winRule">
      <div>
        <Trophy size={16} />
        <strong>集齐三星才通关</strong>
      </div>
      <span>让仿真运行到倒计时归零。提前结束或到时缺星都算未通关，已得星照常记录。</span>
      <small>报告的四项评分各自独立，不设通关分数线。</small>
      <details className="ruleNotes">
        <summary>复稳如何计时，哪些违规会失星？</summary>
        <p>
          有效调度生效、目标达成、全网供电正常、无越限或调节缺额，且遥测齐全、没有待执行指令，才开始计时。条件中断就重新计时。
        </p>
        <p>确认告警只表示收到消息。只做推演、只确认告警或重复原定值，都不算有效调度。</p>
        {rules.length > 0 && (
          <>
            <b>以下教学条款有一项确认违规，就无法获得交班星。</b>
            <ul>
              {rules.map(({ id, text }) => (
                <li key={id}>
                  <span>{id}</span>
                  {text}
                </li>
              ))}
            </ul>
            <small>任务的确认时限可能更短，请同时满足两项要求。</small>
          </>
        )}
      </details>
    </div>
  )
}

// Belongs to the map's layout so it cannot cover a station, tool or order.
export function MissionRibbon({
  goal,
  open,
  objective,
}: {
  goal: Mission
  open: (panel: Panel) => void
  objective: string
}) {
  const s = statusFor(goal)
  const [first, stable, final] = goal.items
  const headline = s.end
    ? final.done
      ? '已通关'
      : '未通关'
    : s.locked
      ? '已失去通关机会'
      : s.state === 'ready'
        ? '保持至交班'
        : '三星通关条件'
  const stages = [
    [starCaption(goal, s), starCaption(goal, s, true), first.missed || (s.end && !first.done)],
    [heldTime(goal), heldTime(goal), !stable.done && (s.end || s.remaining < s.short)],
    [
      s.end ? (goal.handover.early ? '提前结束' : '到时交班') : '自动交班 · ' + time(s.remaining),
      s.end ? '交班' : time(s.remaining),
      !final.done && (s.end || s.locked),
    ],
  ] as const
  const label = s.end ? resultTitle(goal) : s.locked ? s.reasons[0].text : '查看通关条件'
  return (
    <button
      className="missionRibbon"
      data-state={s.state}
      title={label}
      aria-label={[
        display(headline),
        ...stages.map(
          ([full, , missed], i) =>
            display(full) + ' · ' + display(goal.items[i].done ? '已达成' : missed ? '未达成' : '进行中')
        ),
        s.risk && display('风险') + ' ' + s.risk.exposure + '/' + s.cap + 's',
      ]
        .filter(Boolean)
        .join(' / ')}
      onClick={() => open(s.end ? 'report' : 'guide')}
    >
      {goal.budget && (
        <span className="touchObjective">
          {s.end ? resultTitle(goal) : s.locked ? s.reasons[0].text : objective}
        </span>
      )}
      <strong>
        <Trophy size={15} />
        <span className="longLabel">{headline}</span>
        <span className="shortLabel">
          {s.end ? headline : s.locked ? '无法通关' : s.state === 'ready' ? '守到交班' : '三星通关'}
        </span>
        <ChevronRight size={15} />
      </strong>
      {stages.map(([full, brief, missed], i) => (
        <span
          className="starStep"
          data-state={goal.items[i].done ? 'earned' : missed ? 'missed' : 'pending'}
          key={i}
        >
          <Star size={14} />
          <span className="longLabel">{full}</span>
          <span className="shortLabel">{brief}</span>
        </span>
      ))}
      {s.risk && (
        <span className={'ribbonLimit' + (s.risk.exposed || goal.handover.riskExceeded ? ' amber' : '')}>
          风险 {s.risk.exposure}/{s.cap}s
        </span>
      )}
    </button>
  )
}

export function ResultBanner({ goal, details }: { goal: Mission; details: () => void }) {
  const s = statusFor(goal)
  const won = s.state === 'cleared'
  const Icon = won ? Trophy : CircleAlert
  return (
    <section className="resultBanner" data-state={s.state}>
      <Icon size={25} />
      <div>
        <strong>
          {resultTitle(goal)} <span>{goal.stars} / 3 ★</span>
        </strong>
        <p>
          {won
            ? '供电与任务目标保持到交班，整班条件均已满足。'
            : goal.handover.early
              ? '距自动交班还有 ' + time(s.remaining) + ' · ' + (s.reasons[1]?.text ?? '需守至到时')
              : (s.reasons[0]?.text ?? '交班条件未满足')}
        </p>
      </div>
      <button onClick={details}>
        {won ? '回看达成过程' : '查看差距'}
        <ArrowUpRight size={15} />
      </button>
    </section>
  )
}

export function MissionReview({ goal, seek }: { goal: Mission; seek?: (v: number) => void }) {
  const s = statusFor(goal)
  const won = s.state === 'cleared'
  const en = locale() === 'en'
  const labels = [goal.items[0].title, '保持稳定', '到时交班']
  return (
    <section className="missionReview" data-state={s.state}>
      <div className="ruleHeader">
        <Flag size={16} />
        <strong>
          {s.end
            ? won
              ? '三星达成记录'
              : '未通关原因'
            : s.locked
              ? '本局已无法通关'
              : s.state === 'ready'
                ? '保持到自动交班'
                : '本关怎么赢'}
        </strong>
        <small>{goal.stars} / 3 ★</small>
      </div>
      {!s.end && s.objective && (
        <div className="goalNow">
          <b>本关目标</b>
          <span>{s.objective}</span>
        </div>
      )}
      {!s.end && goal.first && !s.locked && (
        <div className="goalNow">
          <b>当前进度</b>
          <span>
            {nextTarget(goal, s)}
            {s.target?.reading && !s.target.reading.startsWith(s.target.title) && (
              <small> · {s.target.reading}</small>
            )}
          </span>
        </div>
      )}
      {!s.end && !s.locked && <WinRule rules={goal.handover.rules} />}
      {s.reasons.length > 0 && (
        <>
          <ol className="missReasons">
            {s.reasons.map(({ text, at }, i) => (
              <li key={i}>
                <span>{text}</span>
                {at &&
                  (seek ? (
                    <button onClick={() => seek(at.v)} title={'回放 · ' + text}>
                      <Play size={12} />
                      {time(at.t)}
                    </button>
                  ) : (
                    <time>{time(at.t)}</time>
                  ))}
              </li>
            ))}
          </ol>
          <small>
            {s.locked ? '你可以继续练习或重新开局。' : '回放时选择“从此练习”，可以保留原局再试。'}
          </small>
        </>
      )}
      <div className="starCriteria">
        {goal.items.map((item, i) => {
          const gone =
            !item.done &&
            (s.end || item.missed || (i === 2 && s.locked) || (i === 1 && s.remaining < s.short))
          const status = item.done
            ? '已达成'
            : gone
              ? '未达成'
              : i === 0 && s.confirm
                ? starCaption(goal, s)
                : i === 1
                  ? goal.hold + ' / ' + goal.required + ' s'
                  : i === 2
                    ? time(s.remaining)
                    : '进行中'
          return (
            <div key={i} data-state={item.done ? 'earned' : gone ? 'missed' : 'pending'}>
              <Star size={15} />
              <b>{labels[i]}</b>
              <span>{status}</span>
            </div>
          )
        })}
      </div>
      {s.locked && <WinRule rules={goal.handover.rules} />}
      {s.end && !won && (
        <small>
          {en ? 'All three stars are required. Scores are separate.' : '需要三星才通关，四项评分独立计算。'}
        </small>
      )}
    </section>
  )
}
