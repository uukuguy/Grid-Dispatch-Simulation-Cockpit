import { useState } from 'react'
import { Flame, Network, SlidersHorizontal } from 'lucide-react'
import type { DialogProps } from './Dialogs'
import { Library } from './Library'
import { Emergency } from './Emergency'
import { ProgramEditor } from './ProgramEditor'
import { Modal } from './ui'
import './training.css'

const pages = [
  { id: 'library', name: '席位任务', icon: Network, Content: Library },
  { id: 'emergency', name: '应急挑战', icon: Flame, Content: Emergency },
  { id: 'composer', name: '故障编排', icon: SlidersHorizontal, Content: ProgramEditor },
] as const
type Page = (typeof pages)[number]['id']

export function TrainingCenter(p: DialogProps) {
  const { o, catalog, replay, open } = p
  const challenges = catalog.courses.filter((c) => c.challenge)
  const first: Page =
    p.panel === 'emergency' || (!p.libraryDesk && challenges.some((c) => c.id === o.course.id))
      ? 'emergency'
      : 'library'
  const [active, setActive] = useState<Page>(first)
  // Keep only visited panes mounted so switching modes never loses an unfinished fault script.
  const [visited, setVisited] = useState<Page[]>([first])
  const allowed = pages.filter(({ id }) => id !== 'composer' || (!replay && o.mode === 'practice'))
  const count = {
    library: catalog.courses.length - challenges.length,
    emergency: challenges.length,
    composer: 0,
  }
  const phase = replay
    ? '回放中'
    : o.phase === 'running'
      ? '运行中'
      : o.phase === 'paused'
        ? '已暂停'
        : '已结束'
  return (
    <Modal
      wide
      cls={'trainingCenter ' + active}
      title="演练中心"
      kicker={'当前 · ' + o.course.title + ' · ' + phase}
      close={() => open(null)}
      tools={
        <div role="group" aria-label="演练类型" className="trainingModes">
          {allowed.map(({ id, name, icon: Icon }) => (
            <button
              key={id}
              data-page={id}
              aria-label={name}
              aria-pressed={active === id}
              onClick={() => {
                if (!visited.includes(id)) setVisited([...visited, id])
                setActive(id)
              }}
            >
              <Icon />
              {name}
              {count[id] > 0 && <b aria-hidden="true">{count[id]}</b>}
            </button>
          ))}
        </div>
      }
    >
      {allowed.map(
        ({ id, name, Content }) =>
          visited.includes(id) && (
            <section key={id} hidden={active !== id} aria-label={name} className="trainingPane">
              <Content {...p} />
            </section>
          )
      )}
    </Modal>
  )
}
