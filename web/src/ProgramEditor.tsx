import { useState } from 'react'
import { Plus, Trash2, Shuffle, Play } from 'lucide-react'
import { canDispatch } from '../../engine/authority'
import { kinds, type Entry, type ProgramKind } from '../../engine/program'
import { Field, type DialogProps } from './Dialogs'
import { time } from './ui'
import { TaskBrief } from './TaskBrief'
import { NewShift } from './NewShift'
import './program.css'

const names: Record<ProgramKind, string> = {
  trip: '设备跳闸',
  derate: '机组限发',
  load: '负荷突变',
  telemetry: '遥测中断',
  lock: '远控闭锁',
  open: '母联分闸',
}
type Resource = { id: string; name: string }

export function ProgramEditor(p: DialogProps) {
  const { o, catalog, start, busy, selected } = p
  const c = catalog.courses.find((c) => c.id === o.course.id)
  const duration = c?.duration ?? o.duration
  const filtered = (a: Resource[]) => a.filter((r) => canDispatch(o.authority, r.id))
  const lines = filtered(o.network.edges.filter((e) => e.kind === 'line'))
  const units = filtered(o.units)
  const links = filtered(o.dc)
  const couplers = filtered(o.network.edges.filter((e) => e.kind === 'coupler'))
  const choices: Record<ProgramKind, Resource[]> = {
    trip: [
      ...lines,
      ...units,
      ...links,
      ...filtered(o.network.edges.filter((e) => e.kind === 'transformer')),
    ],
    derate: units,
    telemetry: filtered(o.network.buses),
    load: [{ id: 'SYSTEM', name: o.areas.length && o.authority?.lead !== 'N' ? '本区总负荷' : '全网总负荷' }],
    lock: [...lines, ...couplers, ...units, ...links],
    open: couplers,
  }
  const make = (kind: ProgramKind, at: number): Entry => {
    const pick = choices[kind]
    const target = pick.find((r) => r.id === selected)?.id ?? pick[0].id
    return {
      type: kind,
      target,
      at,
      ...(kind === 'open' ? {} : { until: Math.min(duration, at + 40) }),
      ...(kind === 'load' ? { value: 1.08 } : kind === 'derate' ? { value: 0.6 } : {}),
    }
  }
  const [append, combine] = useState(false)
  const [seed, roll] = useState(20261224)
  const [spread, vary] = useState(0)
  const [rows, set] = useState<Entry[]>(() => [make('trip', 30)])
  const update = (i: number, next: Entry) => set(rows.map((r, j) => (j === i ? next : r)))
  const snap = catalog.snapshots.find((s) => s.name === o.snapshot)
  const bad = rows.some(
    ({ at, until, value, type }) =>
      !Number.isInteger(at) ||
      at < 1 ||
      at > duration ||
      (until !== undefined && (!Number.isInteger(until) || until <= at || until > duration)) ||
      (value !== undefined && (type === 'load' ? value < 0.5 || value > 1.5 : value < 0.05 || value > 0.95))
  )
  const valid =
    snap && c && o.mode === 'practice' && Number.isInteger(seed) && seed >= 0 && seed <= 4294967295 && !bad
  return (
    <>
      <div className="centerScroll">
        <div className="programName">
          <strong>
            基于当前班次 · {o.authority?.label} · {c?.title}
          </strong>
          <small>
            {o.snapshot}　/　{time(duration)}　/　自编练习不计星
          </small>
        </div>
        <div className="programTools">
          <div className="radioSet">
            <button aria-pressed={!append} onClick={() => combine(false)}>
              仅自编事件
            </button>
            <button aria-pressed={append} onClick={() => combine(true)}>
              叠加标准任务
            </button>
          </div>
          <Field name="时间偏移">
            <select value={spread} onChange={(e) => vary(+e.target.value)}>
              {[0, 5, 15, 30].map((s) => (
                <option key={s} value={s}>
                  {s ? '± ' + s + ' 秒' : '固定时刻'}
                </option>
              ))}
            </select>
          </Field>
          <Field name="场景种子">
            <input
              type="number"
              value={seed}
              min={0}
              max={4294967295}
              onChange={(e) => roll(+e.target.value)}
            />
          </Field>
          <button aria-label="随机种子" onClick={() => roll(crypto.getRandomValues(new Uint32Array(1))[0])}>
            <Shuffle size={16} />
          </button>
        </div>
        <p>
          {append
            ? '保留标准任务事件。请避免与原任务重复编排同一设备。'
            : '保留初态、气象和负荷曲线，用下方事件替换预设故障。'}
          {spread > 0 ? ' 同一事件的触发和释放按种子同步偏移。' : ''}
        </p>
        {append && c && <TaskBrief course={c} />}
        <div className="programStrip" aria-label="计划时段">
          <div className="programScale">
            {[0, 1, 2, 3, 4].map((i) => (
              <small key={i}>{time(Math.round((duration * i) / 4))}</small>
            ))}
          </div>
          {rows.map((r, i) => (
            <div key={i} className={'programBand ' + r.type} title={names[r.type] + ' · ' + r.target}>
              <i
                style={{
                  left: Math.min(100, Math.max(0, (r.at / duration) * 100)) + '%',
                  width: Math.max(0, (((r.until ?? duration) - r.at) / duration) * 100) + '%',
                }}
              />
            </div>
          ))}
        </div>
        <div className="programList">
          {rows.map((r, i) => {
            const adjustable = r.value !== undefined
            return (
              <div className="programRow" key={i} role="group" aria-label={'事件 ' + (i + 1)}>
                <b>{String(i + 1).padStart(2, '0')}</b>
                <Field name="类型">
                  <select
                    value={r.type}
                    onChange={(e) => update(i, make(e.target.value as ProgramKind, r.at))}
                  >
                    {kinds
                      .filter((k) => choices[k].length > 0)
                      .map((k) => (
                        <option key={k} value={k}>
                          {names[k]}
                        </option>
                      ))}
                  </select>
                </Field>
                <Field name="调度对象">
                  <select value={r.target} onChange={(e) => update(i, { ...r, target: e.target.value })}>
                    {choices[r.type].map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} · {a.id}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field name="触发 / 秒">
                  <input
                    type="number"
                    value={r.at}
                    min={1}
                    max={duration}
                    onChange={(e) => update(i, { ...r, at: +e.target.value })}
                  />
                </Field>
                <Field name="释放 / 秒">
                  <input
                    type="number"
                    disabled={r.type === 'open'}
                    value={r.until ?? ''}
                    min={r.at + 1}
                    max={duration}
                    placeholder="不释放"
                    onChange={(e) => update(i, { ...r, until: e.target.value ? +e.target.value : undefined })}
                  />
                </Field>
                <Field name={r.type === 'load' ? '负荷倍率 %' : r.type === 'derate' ? '上限 %' : '幅值'}>
                  <input
                    type="number"
                    min={r.type === 'load' ? 50 : 5}
                    max={r.type === 'load' ? 150 : 95}
                    disabled={!adjustable}
                    placeholder="—"
                    value={r.value == null ? '' : Math.round(r.value * 100)}
                    onChange={(e) => update(i, { ...r, value: +e.target.value / 100 })}
                  />
                </Field>
                <button
                  aria-label={'移除事件 ' + (i + 1)}
                  disabled={rows.length === 1}
                  onClick={() => set(rows.filter((_, j) => j !== i))}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            )
          })}
        </div>
        <div className="programPlus">
          <button
            disabled={rows.length >= 8}
            onClick={() => set([...rows, make('telemetry', Math.min(duration - 25, 30 + rows.length * 25))])}
          >
            <Plus size={15} />
            添加事件
          </button>
          <small>{rows.length} / 8</small>
        </div>
        <p className={bad ? 'amber' : ''}>
          {bad
            ? '请核对时刻或幅值。释放应晚于触发且不超过 ' + duration + ' 秒。'
            : '时间从开局算起。留空释放时间可保持故障。解除线路闭锁后，仍需按票核实并操作两端。'}
        </p>
      </div>
      <NewShift
        p={p}
        title={o.authority.label + ' · ' + rows.length + ' 个事件'}
        detail={append ? '叠加标准任务' : '仅自编事件'}
      >
        <button
          className="primary"
          aria-busy={busy}
          disabled={busy || !valid}
          onClick={() =>
            valid &&
            start(
              {
                model: o.profile.id,
                course: c.id,
                snapshot: snap.id,
                mode: 'practice',
                seed,
                program: { items: rows, spread, append },
              },
              undefined,
              o.authority?.lead === 'N' ? 'national' : o.profile.id === 'lab' ? 'wiring' : 'scene'
            )
          }
        >
          <Play />
          载入自编练习
        </button>
      </NewShift>
    </>
  )
}
