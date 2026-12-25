import { useState } from 'react'
import { CircleCheck, Flame, Play, Target, ArrowRightLeft } from 'lucide-react'
import { tierNames } from '../../engine/difficulty'
import { useRecords } from './Difficulty'
import type { DialogProps } from './Dialogs'
import { Modal, num, time } from './ui'
import { deskCourses } from './Library'
import { Stars } from './Milestones'
import { NewShift } from './NewShift'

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
  const label = model === 'lab' ? '校核网' : o.authority.label
  const initial = view === 'all' ? view : desk === 'union' ? 'national' : view === 'national' ? 'scene' : view
  return (
    <Modal
      title={label + ' · 切换任务'}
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
                {a.kind} · {time(a.duration)} · Lv.{a.level}
              </small>
            </button>
          )
        })}
      </div>
      <div className="quickGoal">
        <Target size={16} />
        <span>{c?.goal ?? '选择本席位的下一项任务，沿用当前难度和电网范围。'}</span>
      </div>
      <NewShift
        p={p}
        title={c?.title ?? '尚未选择'}
        detail={snap.name + (c?.challenge ? ' · 首个故障接管' : '')}
      >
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
      </NewShift>
    </Modal>
  )
}
