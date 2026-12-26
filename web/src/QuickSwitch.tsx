import { useState } from 'react'
import { CircleCheck, Flame, Play, Target, ArrowRightLeft } from 'lucide-react'
import { tierNames } from '../../engine/difficulty'
import { useRecords } from './Difficulty'
import type { DialogProps } from './Dialogs'
import { Modal, num, time } from './ui'
import { deskCourses } from './Library'
import { Stars } from './Milestones'
import { TaskBrief, useDockedBrief } from './TaskBrief'
import { NewShift } from './NewShift'
import { archiveCaption } from './i18n/archiveCaptions'

const categories = ['专属', '共训', '进阶', '挑战']

export function QuickSwitch(p: DialogProps) {
  const { o, catalog, view, busy, open, start } = p
  const original = catalog.courses.find((c) => c.id === o.course.id)
  const model = o.profile.id
  // A provincial duty in the interconnected model retains both its desk and its 50k-bus scope.
  const desk = model === 'union' ? (original?.model ?? 'union') : model
  const available = [
    ...deskCourses(catalog.courses, desk),
    ...catalog.courses.filter((c) => c.challenge && c.model === desk),
  ]
    .filter((c) => c.models.includes(model))
    .sort((a, b) => categories.indexOf(a.kind) - categories.indexOf(b.kind))
  const [selected, choose] = useState('')
  const [seed] = useState(() => crypto.getRandomValues(new Uint32Array(1))[0])
  const tier = o.mission?.training.tier ?? 'standard'
  const best = useRecords(catalog.actor.id, tier)
  const c = available.find((c) => c.id === selected)
  const snap =
    (!c?.challenge && catalog.snapshots.find((s) => s.name === o.snapshot)) ||
    catalog.snapshots.find((s) => s.id === 'evening')!
  const label = model === 'lab' ? '校核网' : archiveCaption(o.authority.label)
  const compact = useDockedBrief()
  const short = label
    .replace('总调度席', '总控席')
    .replace('区域调度席', '区域席')
    .replace('片区调度席', '片区席')
  const initial = view === 'all' ? view : desk === 'union' ? 'national' : view === 'national' ? 'scene' : view
  const launch = (
    <button
      className="primary"
      aria-busy={busy}
      disabled={busy || !c}
      onClick={() =>
        c &&
        start(
          {
            course: c.id,
            model,
            tier,
            mode: 'practice',
            snapshot: snap.id,
            seed: c.challenge ? seed : 20261224,
          },
          undefined,
          initial
        )
      }
    >
      <Play /> {busy ? '载入中' : '载入任务'}
    </button>
  )
  return (
    <Modal
      title={(compact ? short : label) + ' · 切换任务'}
      kicker={'当前 · ' + o.course.title + ' · ' + time(o.t)}
      cls="quickSwitch"
      close={() => open(null)}
    >
      <div className="quickScope">
        <ArrowRightLeft size={16} />
        <strong>{o.profile.name}</strong>
        <span>{num(o.profile.buses, 0)} 母线</span>
        <b>{tierNames[tier]}档</b>
      </div>
      <div className="quickList" role="group" aria-label={label + '任务'}>
        {available.map((a) => {
          const current = o.course.id === a.id && o.course.title === a.title
          return (
            <button
              key={a.id}
              data-lesson={a.id}
              disabled={current}
              aria-pressed={c === a}
              onClick={() => choose(a.id)}
            >
              <span>
                {a.challenge && <Flame size={14} />}
                {a.title}
              </span>
              {current ? (
                <b>本班</b>
              ) : c === a ? (
                <CircleCheck size={15} />
              ) : best[a.id] ? (
                <Stars value={best[a.id]} />
              ) : null}
              <small>
                {a.kind === '进阶' ? '综合处置' : a.kind} · {time(a.duration)} · 复杂度 {a.level}
              </small>
              <span className="courseGoal">{a.goal}</span>
            </button>
          )
        })}
      </div>
      {c ? (
        <TaskBrief
          course={c}
          preset={{ model, snapshot: snap.id, tier, context: label + ' · ' + snap.name, launch }}
        />
      ) : (
        <div className="quickGoal">
          <Target size={16} />
          <span>选择任务查看简介。沿用当前难度和电网范围。</span>
        </div>
      )}
      <NewShift
        p={p}
        title={c?.title ?? '尚未选择'}
        detail={snap.name + (c?.challenge ? ' · 首个故障接管' : '')}
      >
        {launch}
      </NewShift>
    </Modal>
  )
}
