import { useState } from 'react'
import { Check, ChevronRight, Clock3, Flame, Shuffle, Siren, Timer, Zap } from 'lucide-react'
import type { DialogProps } from './Dialogs'
import { TaskBrief, useDockedBrief } from './TaskBrief'
import { NewShift } from './NewShift'
import { Difficulty, useRecords } from './Difficulty'
import { difficulty, tierNames, type Tier } from '../../engine/difficulty'
import { num, time } from './ui'
import { Stars } from './Milestones'
import './emergency.css'

import { sceneCard } from './sceneCards'

function nextSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0]
}

export function Emergency(p: DialogProps) {
  const { catalog, start, o, busy } = p
  const alerts = catalog.courses.filter((x) => x.kind === '挑战' && x.challenge)
  const [key, choose] = useState(o.course.id)
  const [seed, roll] = useState(nextSeed)
  const [tier, pickTier] = useState<Tier>(o.mission?.training.tier ?? 'standard')
  const best = useRecords(catalog.actor.id, tier)
  const c = alerts.find((a) => a.id === key) ?? alerts[0]
  const model = (key: string) => catalog.models.find((m) => m.id === key)!
  const current = model(c.model)
  const label = (id: string) => (id === 'union' ? '总调度席' : model(id).short + '区域调度席')
  const location = (id: string) => (id === 'union' ? '总控席' : model(id).short)
  const duty = difficulty(c, tier)
  const docked = useDockedBrief()
  const launch = (
    <button
      className="primary"
      aria-busy={busy}
      disabled={busy || seed < 0 || seed > 4294967295 || !Number.isInteger(seed)}
      onClick={() =>
        start(
          { tier, model: c.model, course: c.id, mode: 'practice', snapshot: 'evening', seed },
          undefined,
          c.model === 'union' ? 'national' : 'scene'
        )
      }
    >
      <Flame />
      {busy ? '载入中' : '接管现场'}
      <ChevronRight />
    </button>
  )
  const preview = (
    <TaskBrief
      course={c}
      preset={{ model: c.model, snapshot: 'evening', tier, context: label(c.model) + ' · 晚高峰', launch }}
    />
  )
  const mastered = alerts.filter((a) => best[a.id] === 3).length
  return (
    <>
      <div className="centerScroll">
        <div className="crisisTop">
          <span>总调度席与八区 · 直接接管首个故障，分档记录星级</span>
          <b>
            三星 {mastered} / {alerts.length}
          </b>
        </div>
        <div className="crisisLayout">
          <div className="crisisCards">
            {alerts.map((a, i) => (
              <button
                data-incident={a.id}
                key={a.id}
                aria-pressed={a.id === c.id}
                onClick={() => choose(a.id)}
              >
                <div>
                  <span title={label(a.model)}>
                    <b>{String(i + 1).padStart(2, '0')}</b> {location(a.model)}
                  </span>
                  {a === c ? <Check /> : <small>Lv.{a.level}</small>}
                </div>
                <strong>{a.title}</strong>
                <div>
                  <small>{a.tag}</small>
                  {best[a.id] > 0 && <Stars value={best[a.id]} />}
                </div>
                {/* Long inline data URLs can exceed the browser's CSS variable substitution limit. */}
                <img src={sceneCard(a.model)} alt="" draggable={false} />
              </button>
            ))}
          </div>
          <section className="crisisBrief">
            <div className="crisisRadio">
              <Siren />
              {label(c.model)}
              <i /> {c.tag}
              <Stars value={best[c.id] ?? 0} />
            </div>
            {!docked && preview}
            <div className="crisisLimits">
              <div>
                <Clock3 />
                <small>全班时长</small>
                <b>{time(c.duration)}</b>
              </div>
              <div>
                <Timer />
                <small>风险限时</small>
                <b>{duty.riskSeconds} s</b>
              </div>
              <div>
                <Zap />
                <small>处置限额</small>
                <b>{duty.orders} 令</b>
              </div>
            </div>
            <Difficulty course={c} tier={tier} choose={pickTier} />
            <p className="rulesNote">首警 {duty.response} 秒内确认。守住供电、目标与限额直至交班。</p>
            <div className="crisisSeed">
              <span>局号</span>
              <input
                type="number"
                min="0"
                max="4294967295"
                aria-label="挑战局号"
                value={seed}
                onChange={(e) => roll(Number(e.target.value))}
              />
              <button onClick={() => roll(nextSeed())} aria-label="更换局号">
                <Shuffle />
                换一局
              </button>
            </div>
          </section>
        </div>
      </div>
      {docked && preview}
      <NewShift
        p={p}
        title={c.title + ' · ' + location(c.model)}
        detail={tierNames[tier] + ' · ' + num(current.buses, 0) + ' 母线'}
      >
        {launch}
      </NewShift>
    </>
  )
}
