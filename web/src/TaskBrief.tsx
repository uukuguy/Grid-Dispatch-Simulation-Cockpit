import { locale } from './i18n/locale'
import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUpRight, Flag, Star, Focus } from 'lucide-react'
import book from 'virtual:briefings'
import { difficulty, tierNames, type Tier } from '../../engine/difficulty'
import type { Course } from '../../engine/scenario'
import { Modal, time } from './ui'
import { specific } from './missionStatus'
import { WinRule } from './WinConditions'
import './taskBrief.css'

// Render one live preview. On smaller screens it sits outside the scrolling choices.
const compact = matchMedia('(max-width: 900px), (max-height: 680px)')
function onLayoutChange(update: () => void) {
  compact.addEventListener('change', update)
  return () => compact.removeEventListener('change', update)
}
export function useDockedBrief() {
  return useSyncExternalStore(onLayoutChange, () => compact.matches)
}

type Preset = {
  model: string
  snapshot: string
  tier: Tier
  context: string
  launch: ReactNode
}
function StageGuide({ course, preset }: { course: Course; preset: Preset }) {
  const [open, expand] = useState(false)
  const { model, snapshot, tier, context, launch } = preset
  const [list, awards] = book.choices[[model, snapshot, course.id, tier].join('/')]
  const stages = list.map((k) => book.phrases[k])
  const keyStages = stages.filter(([id]) => specific(id))
  const limits = difficulty(course, tier)
  const close = () => expand(false)
  return (
    <>
      <button
        className="briefStages"
        type="button"
        aria-haspopup="dialog"
        aria-label={'查看全部阶段目标 · ' + list.length + ' 项'}
        onClick={() => expand(true)}
      >
        <span className="stageLink">
          <Flag size={14} />
          <strong>阶段目标</strong>
          <b className="winTag">三星通关</b>
          <span>{locale() === 'en' ? 'See all ' + list.length : '查看全部 ' + list.length + ' 项'}</span>
          <ArrowUpRight size={16} />
        </span>
        <span className="goalHighlights">
          {keyStages.map(([id, title]) => (
            <span key={id}>{title}</span>
          ))}
        </span>
      </button>
      {open &&
        createPortal(
          <Modal wide cls="stageGuide" title={course.title} kicker="任务简介" close={close}>
            <div className="guideContext">
              <strong>{context}</strong>
              <span>
                {tierNames[tier]}档 · {time(course.duration)}
              </span>
              <span>
                风险上限 {limits.riskSeconds} 秒{limits.orders ? ' · ' + limits.orders + ' 令' : ''}
              </span>
            </div>
            <div className="guideColumns">
              <WinRule />
              <section aria-label="阶段目标">
                <h3>
                  <Flag size={16} />
                  阶段目标{' '}
                  <small>
                    {list.length}
                    {locale() === 'en' ? '' : ' 项'}
                  </small>
                </h3>
                <ol className="guideSteps">
                  {stages.map(([id, title], i) => (
                    <li key={id} data-stage={id} className={specific(id) ? 'specific' : ''}>
                      <b>{String(i + 1).padStart(2, '0')}</b>
                      <span>{title}</span>
                    </li>
                  ))}
                </ol>
              </section>
              <section aria-label="三星条件">
                <h3>
                  <Star size={17} />
                  三星条件
                </h3>
                {awards.map((k) => {
                  const [title, description] = book.phrases[k]
                  return (
                    <div key={k} className="guideStar">
                      <b>{title}</b>
                      <p>{description}</p>
                    </div>
                  )
                })}
                <div className="guideStory">
                  <strong>{course.goal}</strong>
                  <p>{course.brief}</p>
                </div>
              </section>
            </div>
            <div className="modalFoot">
              <button className="secondary" onClick={close}>
                返回选择
              </button>
              {launch}
            </div>
          </Modal>,
          document.body
        )}
    </>
  )
}

export function TaskBrief({
  course,
  preset,
  children,
}: {
  course: Course
  preset?: Preset
  children?: ReactNode
}) {
  return (
    <section
      className="taskBrief"
      aria-label="任务简介"
      aria-live="polite"
      aria-atomic="true"
      data-preview={course.id}
    >
      <header>
        <b>任务简介</b>
        <h3>{course.title}</h3>
        <small>
          复杂度 {course.level}/5 · {time(course.duration)}
        </small>
      </header>
      <p>{course.brief}</p>
      {preset ? (
        <StageGuide course={course} preset={preset} />
      ) : (
        <div className="taskObjective">
          <Focus size={15} aria-hidden="true" />
          <strong>原任务目标</strong>
          <span>{course.goal}</span>
        </div>
      )}
      {children}
    </section>
  )
}
