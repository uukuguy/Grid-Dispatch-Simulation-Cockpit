import { useState, useEffect } from 'react'
import {
  Plus,
  Check,
  Download,
  GraduationCap,
  LockKeyhole,
  Eye,
  Send,
  RadioTower,
  RefreshCcw,
} from 'lucide-react'
import type { DialogProps } from './Dialogs'
import { CheckField, Field, teacherRole } from './Dialogs'
import type { Disturbance, Scenario } from '../../engine/scenario'
import type { State } from '../../engine/commands'
import type { Meter } from '../../engine/instruments'
import { Modal, Metric, num, time, nameOf } from './ui'
import { call } from './client'
const roles = { learner: '学员', instructor: '教员', admin: '管理员', local: '本地练习' }
export function Identity(p: DialogProps) {
  const actor = p.catalog.actor
  const [role, change] = useState('instructor'),
    [key, set] = useState(''),
    [error, fail] = useState('')
  const [source, setSource] = useState('')
  async function login(who: string) {
    try {
      await call('login', undefined, { role: who, key })
      location.reload()
    } catch (err) {
      fail((err as Error).message)
    }
  }
  async function probe() {
    try {
      const r = await fetch('/api/data/status')
      const data = await r.json()
      setSource(data.message || data.error)
    } catch {
      setSource('接口状态不可用')
    }
  }
  return (
    <Modal title="调度席身份" kicker="OPERATOR" close={() => p.open(null)}>
      <p>当前为{roles[actor.role]}，会话编号供教员分配课程使用。</p>
      <div className="codeBox">{actor.id}</div>
      {teacherRole(p) ? (
        <>
          <button className="primary" onClick={() => p.open('teacher')}>
            <GraduationCap />
            教员控制台
          </button>
          {actor.role === 'admin' && (
            <>
              <button className="secondary" onClick={probe}>
                内网只读接口状态
              </button>
              <p>{source}</p>
            </>
          )}
          <div className="modalFoot">
            <button className="secondary" onClick={() => login('learner')}>
              退出特权身份
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="formGrid">
            <Field name="切换身份">
              <select value={role} onChange={(e) => change(e.target.value)}>
                <option value="instructor">教员</option>
                <option value="admin">管理员</option>
              </select>
            </Field>
            <Field name="本机访问密钥">
              <input
                type="password"
                autoComplete="off"
                value={key}
                onChange={(e) => set(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') login(role)
                }}
              />
            </Field>
          </div>
          {error && <p className="red">{error}</p>}
          <div className="modalFoot">
            <button className="secondary" onClick={() => p.open('archive')}>
              分配给我的课程
            </button>
            <button className="primary" disabled={!key} onClick={() => login(role)}>
              <LockKeyhole />
              登录
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}
const types = {
  trip: '保护退出',
  repair: '修复释放',
  open: '母联分闸',
  load: '负荷倍率',
  derate: '机组降额',
  lock: '远控闭锁',
  unlock: '远控恢复',
  telemetry: '量测缺失',
  restoreTelemetry: '量测恢复',
}
type Truth = { scenario: Scenario; s: State; m: Meter }
export function Teacher(p: DialogProps) {
  const { o, catalog, open, start, busy, run } = p
  const [tab, choose] = useState(0),
    [truth, set] = useState<Truth>(),
    [error, fail] = useState('')
  const exampleLine =
    o.network.edges.find((e) => e.id === 'L24')?.id ?? o.network.edges.find((e) => e.kind === 'line')!.id
  const [target, asset] = useState(exampleLine),
    [at, when] = useState(o.t + 20),
    [kind, what] = useState<Disturbance['type']>('trip'),
    [value, mult] = useState(0.7)
  const [course, plan] = useState(
      catalog.courses.find((c) => c.id === o.course.id)?.id ??
        catalog.courses.find((c) => c.models.includes(o.profile.id))!.id
    ),
    [exam, mode] = useState(false),
    [pause, allow] = useState(false),
    [duration, limit] = useState(600)
  const [latency, lag] = useState(0),
    [examinee, user] = useState(''),
    [level, rate] = useState(3),
    [objective, goal] = useState('')
  const [items, save] = useState<Disturbance[]>([]),
    [rules, apply] = useState(catalog.rules.map((r) => r.id))
  const read = () =>
    void call<Truth>('truth', o.id)
      .then(set)
      .catch((e) => fail(e.message))
  useEffect(read, [o.id, tab])
  const event: Disturbance = {
    at,
    type: kind,
    target,
    ...(kind === 'derate' || kind === 'load' ? { value } : {}),
  }
  if (!teacherRole(p)) return null
  const edit = (
    <div className="injectBox">
      <div className="formGrid">
        <Field name="事件">
          <select
            value={kind}
            onChange={(e) => {
              const t = e.target.value as Disturbance['type']
              what(t)
              asset(
                t === 'load'
                  ? 'SYSTEM'
                  : t === 'open'
                    ? (o.network.edges.find((e) => e.kind === 'coupler')?.id ?? '')
                    : t === 'derate'
                      ? 'G2'
                      : t.toLowerCase().includes('telemetry')
                        ? 'B3'
                        : exampleLine
              )
            }}
          >
            {Object.entries(types).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field name="目标设备 ID">
          <input value={target} onChange={(e) => asset(e.target.value)} list="equipment" />
          <datalist id="equipment">
            {[...o.network.buses, ...o.network.edges, ...o.units, ...o.dc].map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </datalist>
        </Field>
        <Field name="演练开始后秒数">
          <input type="number" value={at} onChange={(e) => when(+e.target.value)} />
        </Field>
        {(kind === 'derate' || kind === 'load') && (
          <Field name="额定值或负荷倍率">
            <input type="number" step=".01" value={value} onChange={(e) => mult(+e.target.value)} />
          </Field>
        )}
        <button
          className="secondary"
          disabled={busy || (tab === 0 && at <= o.t)}
          onClick={() => {
            if (tab === 0) {
              run('inject', event)
              when(at + 20)
            } else {
              save([...items, event])
              when(at + 20)
            }
          }}
        >
          <Plus />
          {tab === 0 ? '注入当前演练' : '加入剧本'}
        </button>
      </div>
    </div>
  )
  return (
    <Modal title="教员控制台" kicker={'INSTRUCTOR / ' + o.profile.name} close={() => open(null)} wide>
      <div className="tabRow">
        {['当前演练', '课程编排', '真值与事件'].map((s, i) => (
          <button key={i} className={i === tab ? 'active' : ''} onClick={() => choose(i)}>
            {s}
          </button>
        ))}
      </div>
      {error && <p className="red">{error}</p>}
      {tab === 0 && (
        <>
          <p>
            仿真时间 {time(o.t)} · v{o.version} · 注入事件仅在指定时刻进入状态。
          </p>
          {edit}
          <div className="modalFoot">
            <button className="secondary" onClick={() => run('pause')}>
              教员暂停
            </button>
            <button className="secondary" onClick={() => run('advance', { seconds: 5 })}>
              推进 5 s
            </button>
            <button className="primary" onClick={() => run('resume')}>
              继续运行
            </button>
          </div>
        </>
      )}
      {tab === 1 && (
        <>
          <p>
            基于当前模型和工况新建课程。若添加编排事件，将替换默认剧本。未提供学员编号时由当前席位试运行。
          </p>
          <div className="formGrid">
            <Field name="基础任务">
              <select value={course} onChange={(e) => plan(e.target.value)}>
                {catalog.courses
                  .filter((c) => c.models.includes(o.profile.id))
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
              </select>
            </Field>
            <Field name="训练目标">
              <input value={objective} placeholder="沿用基础任务" onChange={(e) => goal(e.target.value)} />
            </Field>
            <Field name="分配给学员 ID">
              <input value={examinee} onChange={(e) => user(e.target.value)} placeholder="S-…" />
            </Field>
            <Field name="时长（秒）">
              <input
                type="number"
                min="30"
                max="3600"
                value={duration}
                onChange={(e) => limit(+e.target.value)}
              />
            </Field>
            <Field name="量测延迟（秒）">
              <input type="number" min="0" max="30" value={latency} onChange={(e) => lag(+e.target.value)} />
            </Field>
            <Field name="难度（1–5）">
              <input type="number" min="1" max="5" value={level} onChange={(e) => rate(+e.target.value)} />
            </Field>
            <CheckField label="考试模式" value={exam} set={mode} />
            <CheckField label="考试允许暂停" disabled={!exam} value={pause} set={allow} />
          </div>
          <div className="ruleList">
            {catalog.rules.map((r) => (
              <CheckField
                key={r.id}
                label={r.title}
                value={rules.includes(r.id)}
                set={(yes) => apply(yes ? [...rules, r.id] : rules.filter((k) => k !== r.id))}
              />
            ))}
          </div>
          {edit}
          <div className="list">
            {items.map((e, i) => (
              <button key={i} onClick={() => save(items.filter((_, k) => k !== i))}>
                {time(e.at)} · {types[e.type]} · {e.target} <span>移除</span>
              </button>
            ))}
          </div>
          <div className="modalFoot">
            <button
              className="primary"
              aria-busy={busy}
              disabled={busy}
              onClick={() =>
                start(
                  {
                    course,
                    model: o.profile.id,
                    snapshot: catalog.snapshots.find((s) => s.name === o.snapshot)?.id ?? 'evening',
                    mode: exam ? 'exam' : 'practice',
                    seed: 20261224,
                  },
                  {
                    events: items.length ? items : undefined,
                    latency,
                    level,
                    duration,
                    objective: objective || undefined,
                    rules,
                    allowPause: pause,
                    examinee: examinee.trim() || undefined,
                  }
                )
              }
            >
              创建课程
            </button>
          </div>
        </>
      )}
      {tab === 2 && truth && (
        <>
          <div className="between">
            <h3>教员真值 · v{truth.s.v}</h3>
            <button className="secondary" onClick={read}>
              <RefreshCcw />
              刷新
            </button>
          </div>
          <div className="metrics">
            <Metric label="负荷" value={num(truth.m.summary.demand)} unit="MW" />
            <Metric label="最高负载" value={num(truth.m.summary.peak)} unit="%" />
            <Metric label="失供" value={num(truth.m.summary.unserved)} unit="MW" />
          </div>
          <p>
            {truth.scenario.source} · {truth.scenario.sample} · 种子 {truth.scenario.opts.seed} ·{' '}
            {truth.scenario.feasibility}
          </p>
          <div className="list">
            {[...truth.scenario.events, ...truth.s.injected]
              .sort((a, b) => a.at - b.at)
              .map((e, i) => (
                <div className="record" key={i}>
                  {time(e.at)} · {types[e.type]} · {nameOf(o, e.target)} {e.value ?? ''}
                </div>
              ))}
          </div>
        </>
      )}
    </Modal>
  )
}
