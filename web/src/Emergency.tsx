import { useState, type CSSProperties } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Clock3,
  Flame,
  GraduationCap,
  RadioTower,
  Shuffle,
  Siren,
  Timer,
  TriangleAlert,
  Zap,
} from 'lucide-react'
import type { DialogProps } from './Dialogs'
import { teacherRole } from './Dialogs'
import { Difficulty, useRecords } from './Difficulty'
import { difficulty, type Tier } from '../../engine/difficulty'
import { Modal, num, time } from './ui'
import { Stars } from './Milestones'
import './emergency.css'

const art = import.meta.glob<string>(['./art/*.webp', '!./art/B*.webp'], { eager: true, import: 'default' })
function nextSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0]
}

export function Emergency(p: DialogProps) {
  const { catalog, open, start, o, busy } = p
  const alerts = catalog.courses.filter((x) => x.kind === '挑战' && x.challenge)
  const [key, choose] = useState(o.course.id)
  const [seed, roll] = useState(nextSeed)
  const [tier, pickTier] = useState<Tier>(o.mission?.training.tier ?? 'standard')
  const best = useRecords(catalog.actor.id, tier)
  const c = alerts.find((a) => a.id === key) ?? alerts[0]
  const model = (key: string) => catalog.models.find((m) => m.id === key)!
  const current = model(c.model)
  const artFor = (id: string) => art['./art/' + (id === 'union' ? 'atlas' : id) + '.webp']
  const label = (id: string) => (id === 'union' ? '国调' : model(id).short + '省调')
  const duty = difficulty(c, tier)
  const mastered = alerts.filter((a) => best[a.id] === 3).length
  return (
    <Modal wide cls="emergency" title="应急挑战" kicker="TIDAL GRID   /   INCIDENTS" close={() => open(null)}>
      <div className="crisisTop">
        <button onClick={() => open('library')}>
          <ArrowLeft />
          演练中心
        </button>
        <span>国调与八省 · 直接接管首个故障，分档记录星级</span>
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
              style={{ '--place': 'url("' + artFor(a.model) + '")' } as CSSProperties}
            >
              <div>
                <span>
                  <b>{String(i + 1).padStart(2, '0')}</b> {label(a.model)}
                </span>
                {a === c ? <Check /> : <small>Lv.{a.level}</small>}
              </div>
              <strong>{a.title}</strong>
              <div>
                <small>{a.tag}</small>
                {best[a.id] > 0 && <Stars value={best[a.id]} />}
              </div>
            </button>
          ))}
        </div>
        <section className="crisisBrief">
          <div className="crisisRadio">
            <Siren />
            {label(c.model)}
            <i /> {c.tag}
          </div>
          <div className="between">
            <h3>{c.title}</h3>
            <Stars value={best[c.id] ?? 0} />
          </div>
          <p>{c.brief}</p>
          <div className="successGoal">
            <RadioTower />
            <b>{c.goal}</b>
          </div>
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
      <div className="modalFoot">
        {teacherRole(p) ? (
          <button className="secondary" onClick={() => open('teacher')}>
            <GraduationCap />
            教员编排
          </button>
        ) : (
          <small>
            <TriangleAlert />
            合成教学 · 准静态 AC
          </small>
        )}
        <div>
          <b>{current.name}</b>
          <small>{num(current.buses, 0)} 母线</small>
        </div>
        <button
          className="primary"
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
      </div>
    </Modal>
  )
}
