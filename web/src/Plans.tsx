import { useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChartNoAxesCombined,
  ChevronRight,
  GitCompareArrows,
  Layers,
  MapPin,
  Play,
  Plus,
  ScanLine,
  X,
  Zap,
} from 'lucide-react'
import type { Study } from '../../engine/planning'
import type { Intent } from '../../engine/commands'
import type { Live } from '../../engine/runtime'
import { Modal, clock, intentText, nameOf, num, type Panel } from './ui'
import './plans.css'

type Draft = { steps: Intent[]; result?: Study; error?: string }
type Lane = 0 | 1
const names = ['A', 'B']
const empty = (): [Draft, Draft] => [{ steps: [] }, { steps: [] }]

export function usePlans(o: Live | undefined, watchOnly: boolean) {
  const [lanes, set] = useState(empty)
  const [lane, pick] = useState<Lane>(0)
  const [single, direct] = useState(false)
  const [editing, edit] = useState(false)
  const [overlay, show] = useState(false)
  const [reviewing, review] = useState(false)
  const enabled = !!o && o.mode === 'practice' && !watchOnly
  const active = enabled && !single
  const draft = lanes[lane]
  const fresh = (d: Draft) => (d.result?.version === o?.version ? d.result : undefined)
  const prediction = fresh(draft)
  const outline = (index: Lane) => {
    pick(index)
    edit(false)
    show(!!fresh(lanes[index]))
  }
  function reset() {
    set(empty())
    pick(0)
    show(false)
    edit(false)
    review(false)
  }
  function update(steps: Intent[]) {
    set((current) => {
      const next: [Draft, Draft] = [...current]
      next[lane] = { steps }
      return next
    })
    show(false)
    edit(false)
  }
  function result(res: Study | string) {
    set((current) => {
      if (current[lane].steps !== draft.steps) return current
      const next: [Draft, Draft] = [...current]
      next[lane] = { steps: draft.steps, ...(typeof res === 'string' ? { error: res } : { result: res }) }
      return next
    })
    show(typeof res !== 'string')
  }
  function move(index: number, to: number) {
    if (index === to || to < 0 || to >= draft.steps.length || index < 0 || index >= draft.steps.length) return
    const next = draft.steps.slice()
    next.splice(to, 0, ...next.splice(index, 1))
    update(next)
  }
  function stage(i: Intent) {
    if (draft.steps.length >= 4) return false
    update([...draft.steps, i])
    return true
  }
  return {
    active,
    enabled,
    single,
    direct,
    lanes,
    lane,
    pick: outline,
    draft,
    stage,
    result,
    editing,
    edit: (value: boolean) => {
      edit(value)
      show(false)
    },
    reset,
    prediction,
    projection: active && overlay && prediction ? { result: prediction, label: names[lane] } : undefined,
    show,
    reviewing: active && reviewing,
    review,
    move,
    fresh,
    remove: (index: number) => update(draft.steps.filter((_, j) => j !== index)),
    consumed: (intent: Intent) => {
      if (active && draft.steps[0] === intent) update(draft.steps.slice(1))
    },
  }
}
export type Plans = ReturnType<typeof usePlans>

type Props = {
  o: Live
  plans: Plans
  busy: boolean
  open: (p: Panel) => void
  select: (id: string) => void
  study: () => void
  issue: (i: Intent) => void
}
export function PlanTabs({ plans, busy }: Pick<Props, 'plans' | 'busy'>) {
  return (
    <div className="draftTabs" role="group" aria-label="备选方案">
      {plans.lanes.map((d, i) => (
        <button
          key={i}
          aria-pressed={i === plans.lane}
          aria-label={'方案 ' + names[i]}
          disabled={busy}
          onClick={() => plans.pick(i as Lane)}
        >
          {names[i]}
          <small>{d.steps.length}</small>
          {plans.fresh(d) && <i />}
        </button>
      ))}
    </div>
  )
}
function compact(i: Intent) {
  switch (i.kind) {
    case 'switch':
      return (
        (i.target.endsWith(':T') ? '末端 ' : i.target.endsWith(':F') ? '首端 ' : '') +
        (i.closed ? '合闸' : '分闸')
      )
    case 'agc':
      return i.enabled ? num(i.mw) + ' MW' : '退出'
    case 'generator':
    case 'dc':
      return num(i.mw) + ' MW'
    default:
      return ''
  }
}
function delta(now: number | null, next: number | null, unit: string) {
  if (now == null || next == null) return '—'
  const diff = Math.round((next - now) * 10) / 10
  return (diff > 0 ? '+' : '') + num(diff) + unit
}
export function PlanBoard({ o, plans: p, busy, open, select, study }: Props & { showDevice: () => void }) {
  const { draft, lane, prediction } = p
  const { steps } = draft
  const canCompare = p.lanes.some((d) => d.steps.length)
  const stale = draft.result && !prediction
  const [dragging, drag] = useState<number>()
  const impact = prediction?.end
  const current = o.summary
  return (
    <section className="planning" aria-label="调度方案">
      <div className="planHeading">
        <strong>
          <Layers /> 调度方案
        </strong>
        <PlanTabs plans={p} busy={busy} />
        <span className="planHelp">{steps.length ? '按序生效 · 拖动换序' : '从地图选择设备拟令'}</span>
        <button
          className="comparePlans"
          aria-label="对比方案"
          disabled={!canCompare || busy}
          onClick={() => p.review(true)}
        >
          <GitCompareArrows />
          对比
        </button>
        <button
          aria-label="单令模式"
          className="singleMode"
          onClick={() => p.direct(true)}
          title="切换到单令模式，保留草案"
        >
          <Zap />
          单令
        </button>
      </div>
      <div className="planSlots">
        {Array.from({ length: 4 }, (_, j) => {
          const item = steps[j]
          if (!item)
            return (
              <button
                className={'vacancy ' + (j === steps.length ? 'next' : 'later')}
                disabled={busy}
                key={j}
                aria-label={'添加第 ' + (steps.length + 1) + ' 条调度指令'}
                onClick={() => open('dispatch')}
              >
                {j === steps.length ? (
                  <>
                    <Plus />
                    <span>{j === 0 ? '拟定首令' : '追加指令'}</span>
                  </>
                ) : (
                  <small>0{j + 1}</small>
                )}
              </button>
            )
          const id = item.target.split(':')[0]
          return (
            <div
              className="planCard"
              key={j}
              draggable={!busy}
              onDragStart={(ev) => {
                drag(j)
                ev.dataTransfer.setData('text/plain', String(j))
              }}
              onDragEnd={() => drag(undefined)}
              onDragOver={(ev) => ev.preventDefault()}
              onDrop={(ev) => {
                ev.preventDefault()
                if (dragging != null && !busy) p.move(dragging, j)
                drag(undefined)
              }}
              onKeyDown={(ev) => {
                if (!busy && ev.altKey && ['ArrowRight', 'ArrowLeft'].includes(ev.key)) {
                  ev.preventDefault()
                  p.move(j, j + (ev.key === 'ArrowRight' ? 1 : -1))
                }
              }}
            >
              <button
                title={intentText(o, item) + ' · Alt + 方向键换序'}
                aria-label={'定位第 ' + (j + 1) + ' 令 · ' + intentText(o, item)}
                onClick={() => select(id)}
              >
                <b>{j + 1}</b>
                <div>
                  <strong>{nameOf(o, id).split(' · ').at(-1)}</strong>
                  <small>{compact(item)}</small>
                </div>
              </button>
              <button
                className="discard"
                aria-label={'移除第 ' + (j + 1) + ' 令'}
                onClick={() => p.remove(j)}
                disabled={busy}
              >
                <X />
              </button>
            </div>
          )
        })}
      </div>
      <div className="planFoot">
        {draft.error ? (
          <span className="red" title={draft.error}>
            {draft.error}
          </span>
        ) : !o.canStudy ? (
          <span>当前量测不支持推演</span>
        ) : impact ? (
          <button
            className="showImpact"
            aria-pressed={!!p.projection}
            onClick={() => p.show(!p.projection)}
            title="切换地图推演结果与现场潮流"
          >
            <ChartNoAxesCombined />
            <span>{p.projection ? '实况' : '叠加'}</span>
            <b>失供 {delta(current.unserved, impact.unserved, ' MW')}</b>{' '}
            <b>峰值 {delta(current.peak, impact.peak, '百分点')}</b>
          </button>
        ) : (
          <span className={stale ? 'amber' : ''}>
            {stale
              ? '工况已变 · 请重新推演'
              : steps.length
                ? '方案 ' + names[lane] + ' · 未签发'
                : '可拟两套方案，比较供电与过载'}
          </span>
        )}
        <button className="study" disabled={!steps.length || !o.canStudy || busy} onClick={study}>
          <Play />
          推演 <small>{Math.min(30, o.duration - o.t)}s</small>
        </button>
        <button className="primary sign" onClick={() => p.review(true)} disabled={busy || !steps.length}>
          复核
          <ChevronRight />
        </button>
      </div>
    </section>
  )
}
function forecast(s: Study) {
  return [
    ['失供负荷', num(s.end.unserved) + ' MW'],
    ['最高负载率', num(s.end.peak) + '%'],
    ['上调备用', num(s.end.reserve) + ' MW'],
    ['过载累计', s.exposure.thermal + ' s'],
    ['失供电量', num(s.exposure.energy, 3) + ' MWh'],
    ['电压越限', s.end.voltage + ' 处'],
  ]
}
export function ReviewPlans({ o, plans: p, study, issue, busy, select }: Props) {
  const { draft, lane } = p
  const end = p.prediction
  const close = () => p.review(false)
  const ready = draft.steps.length > 0
  return (
    <Modal cls="planReview" wide title="方案对比与复核" kicker="DISPATCH STUDY" close={close}>
      <div className="studySummary">
        <ScanLine />
        <b>实况 {clock(o)}</b>
        <span>失供 {num(o.summary.unserved)} MW</span>
        <span>最高负载率 {num(o.summary.peak)}%</span>
        <span>上调备用 {num(o.summary.reserve)} MW</span>
      </div>
      <div className="twinPlans">
        {p.lanes.map((d, n) => {
          const s = p.fresh(d)
          return (
            <section key={n} className={n === lane ? 'current' : ''}>
              <button
                className="laneTitle"
                aria-pressed={lane === n}
                onClick={() => p.pick(n as Lane)}
                disabled={busy}
              >
                <strong>
                  方案 {names[n]} <small>{d.steps.length}/4</small>
                </strong>
                <span>{n === lane ? '当前方案' : '选用此案'}</span>
              </button>
              {d.steps.length === 0 && <p>空白方案 · 在图上拟令后回到此处对比。</p>}
              {d.steps.map((i, j) => (
                <div className="reviewStep" key={j}>
                  <span>{j + 1}</span>
                  <button
                    className="orderTarget"
                    onClick={() => {
                      close()
                      select(i.target.split(':')[0])
                    }}
                  >
                    <MapPin />
                    {intentText(o, i)}
                  </button>
                  {s && <small>+{s.stages[j].t - s.start}s</small>}
                  {lane === n && (
                    <>
                      <button
                        aria-label={'第 ' + (j + 1) + ' 令前移'}
                        disabled={busy || !j}
                        onClick={() => p.move(j, j - 1)}
                      >
                        <ArrowLeft />
                      </button>
                      <button
                        aria-label={'第 ' + (j + 1) + ' 令后移'}
                        disabled={busy || j === d.steps.length - 1}
                        onClick={() => p.move(j, j + 1)}
                      >
                        <ArrowRight />
                      </button>
                      <button
                        aria-label={'删除第 ' + (j + 1) + ' 令'}
                        disabled={busy}
                        onClick={() => p.remove(j)}
                      >
                        <X />
                      </button>
                    </>
                  )}
                </div>
              ))}
              {s ? (
                <>
                  <div className="studyTime">
                    推演至 {clock(o, s.end.t)} · {s.end.t - s.start} 秒
                  </div>
                  <div className="forecast">
                    {forecast(s).map(([name, value]) => (
                      <div key={name}>
                        <small>{name}</small>
                        <b>{value}</b>
                      </div>
                    ))}
                  </div>
                  <p>
                    期间峰值 {num(s.exposure.peak)}% · 最多失供 {num(s.exposure.unserved)} MW
                  </p>
                  {(s.end.low || s.end.exchange || s.end.agc || s.end.unserved == null) && (
                    <p className="amber">
                      {[
                        s.end.low && '备用不足',
                        s.end.exchange && '交换越限',
                        s.end.agc && '调节饱和',
                        s.end.unserved == null && '供电状态未验证',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </>
              ) : d.error ? (
                <p className="red">{d.error}</p>
              ) : (
                d.steps.length > 0 && <p>{d.result ? '原推演已失效 · 请按当前工况重算' : '尚未推演'}</p>
              )}
            </section>
          )
        })}
      </div>
      <p className="studyNote">
        负荷和天气按当前值保持，保留爬坡、保护和已受理指令。每令生效后再下达下一令。推演不包含后续外部扰动，实际执行逐条确认。
      </p>
      <div className="modalFoot">
        <button className="secondary" onClick={close}>
          返回沙盘
        </button>
        <button className="secondary" onClick={study} disabled={busy || !ready || !o.canStudy}>
          {busy ? '计算中' : end ? '重新推演' : '推演方案 ' + names[lane]}
        </button>
        <button
          className="primary"
          onClick={() => {
            close()
            issue(draft.steps[0])
          }}
          disabled={busy || !ready}
        >
          核对首令 <ChevronRight />
        </button>
      </div>
    </Modal>
  )
}
