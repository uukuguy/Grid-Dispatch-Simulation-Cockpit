import { useState, useEffect, type ReactNode } from 'react'
import {
  Activity,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  CircleHelp,
  ClipboardCheck,
  CloudLightning,
  Cpu,
  Earth,
  Eye,
  Factory,
  Flag,
  Flame,
  Focus,
  Gauge,
  GraduationCap,
  History,
  Info,
  Layers,
  LockKeyhole,
  MapPin,
  Mountain,
  MousePointer2,
  Network,
  Pause,
  Play,
  Plus,
  Power,
  RadioTower,
  RotateCcw,
  Scan,
  Search,
  Settings2,
  ShieldAlert,
  SlidersHorizontal,
  Timer,
  TriangleAlert,
  UtilityPole,
  Waypoints,
  Wind,
  X,
  Zap,
} from 'lucide-react'
import type { BaseProps } from './Hud'
import type { Report } from '../../engine/evaluation'
import type { Create, Director } from '../../engine/scenario'
import type { Intent } from '../../engine/commands'
import type { Summary } from '../../engine/instruments'
import type { Listing } from '../../engine/runtime'
import {
  Modal,
  Metric,
  Plot,
  IconButton,
  clock,
  num,
  time,
  nameOf,
  intentText,
  pictures,
  type Panel,
} from './ui'
import { call, offline } from './client'
import { Range } from './Inspector'
import { Teacher, Identity } from './Teacher'
import { Archive, Results, Ledger } from './Results'
import { Detail, SearchBox, Charts } from './Explore'

type Filter = { region: string; kv: string; flows: boolean; labels: boolean }
export type DialogProps = BaseProps & {
  panel: Panel
  selected: string
  intent?: Intent
  busy: boolean
  readOnly: boolean
  zone: string
  group: string
  focusedAsset: string
  replay: boolean
  start: (options: Create, director?: Director) => void
  archive: (id: string, finished: boolean) => void
  branch: (v: number) => void
  select: (id: string) => void
  net: (id: string, group?: string, asset?: string) => void
  run: (op: string, data?: unknown) => void
  seek: (v: number) => void
  send: (i: Intent, ticket: string, reason: string, advance: boolean) => void
  order: (i: Intent) => void
  report?: Report
  refresh: () => void
  filter: Filter
  setFilter: (f: Filter) => void
  motion: boolean
  setMotion: (x: boolean) => void
  home: () => void
}

export const teacherRole = (p: BaseProps) => ['instructor', 'admin'].includes(p.catalog.actor.role)
export function Field({ name, children }: { name: string; children: ReactNode }) {
  return (
    <label className="fieldLabel">
      <span>{name}</span>
      {children}
    </label>
  )
}
export function CheckField({
  label,
  value,
  set,
  disabled = false,
}: {
  label: string
  value: boolean
  set: (b: boolean) => void
  disabled?: boolean
}) {
  return (
    <label className="check">
      <input type="checkbox" checked={value} onChange={(e) => set(e.target.checked)} disabled={disabled} />
      {label}
    </label>
  )
}
export function Empty({ text }: { text: string }) {
  return (
    <div className="empty">
      <Info />
      {text}
    </div>
  )
}
function Confirm({ o, open, intent: i, busy, send }: DialogProps & { intent: Intent }) {
  const close = () => open(null)
  const [ticket, setTicket] = useState(''),
    [reason, setReason] = useState(''),
    [advance, tick] = useState(true)
  const [pred, setPred] = useState<{ summary: Summary; t: number }>(),
    [error, setError] = useState(''),
    [pending, predicting] = useState(false)
  const left = i.target.split(':')[0],
    e = o.network.edges.find((e) => e.id === left),
    unit = o.units.find((u) => u.id === left)
  const delay = unit?.delay ?? o.dc.find((d) => d.id === left)?.delay ?? (e?.kind === 'coupler' ? 3 : 2)
  const step = o.phase === 'paused' && o.canStep
  async function preview() {
    predicting(true)
    setError('')
    try {
      setPred(await call('preview', o.id, i))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      predicting(false)
    }
  }
  return (
    <Modal title="核对调度指令" kicker={'ORDER / ' + i.target} close={close}>
      <div className="orderDetail">
        <Zap />
        <div>
          <strong>{intentText(o, i)}</strong>
          <p>
            {e
              ? nameOf(o, e.from) + ' → ' + nameOf(o, e.to)
              : i.kind === 'agc'
                ? '参与 ' +
                  Object.keys(i.weights)
                    .filter((k) => i.weights[k] > 0)
                    .join(' · ')
                : unit
                  ? '当前实际出力 ' + num(unit.p) + ' MW'
                  : '教学仿真工作副本'}
          </p>
        </div>
      </div>
      <div className="miniGrid">
        <span>
          当前仿真时刻 <b>{clock(o)}</b>
        </span>
        <span>
          预计延迟 <b>{delay} s</b>
        </span>
      </div>
      {i.kind === 'switch' && (
        <div className="note amber">
          <ShieldAlert />
          操作会改变电气连接。教学规则要求填写票号和理由，缺项将记录流程证据。
        </div>
      )}
      <div className="formGrid">
        <Field name="操作票号">
          <input
            maxLength={50}
            value={ticket}
            onChange={(e) => setTicket(e.target.value)}
            placeholder="如 YG-001"
          />
        </Field>
        <Field name="操作理由">
          <input
            maxLength={200}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="记录处置意图"
          />
        </Field>
      </div>
      {o.hint && (
        <div className="preview">
          <button disabled={pending || busy} onClick={preview}>
            <Eye />
            {pending ? '预演计算中' : '操作前预演'} <ChevronRight />
          </button>
          {pred && (
            <>
              <div className="metrics">
                <Metric label="最高负载率" value={num(pred.summary.peak)} unit="%" />
                <Metric label="失供" value={num(pred.summary.unserved)} unit="MW" />
                <Metric label="交换" value={num(pred.summary.external)} unit="MW" />
              </div>
              <p>预演至 {clock(o, pred.t)} · 不含未来外部事件，实际结果以执行时为准。</p>
            </>
          )}
          {error && <p className="red">{error}</p>}
        </div>
      )}
      {step && <CheckField label="提交后推进至预计生效时刻" value={advance} set={tick} />}
      <div className="modalFoot">
        <button className="secondary" onClick={close}>
          取消
        </button>
        <button
          className="primary"
          disabled={busy || pending}
          onClick={() => send(i, ticket, reason, step && advance)}
        >
          <Check />
          确认下令
        </button>
      </div>
    </Modal>
  )
}
function AGCPanel({ o, order, readOnly, open }: DialogProps) {
  const [weights, set] = useState({ ...o.agc.weights }),
    [mw, change] = useState(o.agc.mw)
  const chosen = o.units.filter((g) => weights[g.id] > 0 && g.online)
  const cap = chosen.reduce((s, u) => s + u.cap, 0),
    floor = chosen.reduce((s, u) => s + u.min, 0)
  const now = chosen.reduce((s, u) => s + (u.p ?? 0), 0)
  const put = (enabled: boolean) => order({ kind: 'agc', target: 'AGC', enabled, mw, weights })
  return (
    <Modal title="有功调节 · 简化 AGC" kicker="GENERATION CONTROL" close={() => open(null)}>
      <p>按参与系数分配总有功目标。达到限值后自动再分配，剩余缺口单独告警。退出后机组保持已分配目标。</p>
      <div className="metrics">
        <Metric label="参与机组出力" value={num(now)} unit="MW" />
        <Metric label="上调空间" value={num(cap - now)} unit="MW" />
        <Metric label="调节缺口" value={num(o.agc.shortfall)} unit="MW" />
      </div>
      <div className="agcUnits">
        {o.units.map((u) => (
          <div key={u.id} className="between">
            <CheckField
              label={u.name}
              disabled={readOnly || !u.online || !!u.lock}
              value={weights[u.id] > 0}
              set={(enabled) => set({ ...weights, [u.id]: enabled ? u.weight || 1 : 0 })}
            />
            <small>
              {num(u.p)} / {num(u.cap, 0)} MW
            </small>
            <input
              aria-label={u.name + '参与系数'}
              type="number"
              disabled={readOnly || !u.online}
              value={weights[u.id] || 0}
              min="0"
              max="1000"
              step=".1"
              onChange={(e) => set({ ...weights, [u.id]: Math.min(1000, Math.max(0, +e.target.value)) })}
            />
          </div>
        ))}
      </div>
      <div className="edit">
        <div className="editLabel">
          <strong>参与机组总目标</strong>
          <span>
            可调 {num(floor, 0)} – {num(cap, 0)} MW
          </span>
        </div>
        <Range value={mw} min={0} max={Math.max(cap * 1.2, mw, 1)} set={change} disabled={readOnly} />
        {(mw < floor || mw > cap) && <p className="amber">超出可调范围，部分机组将饱和。</p>}
      </div>
      <div className="modalFoot">
        <button className="secondary" disabled={readOnly || !o.agc.enabled} onClick={() => put(false)}>
          退出 AGC
        </button>
        <button className="primary" disabled={readOnly || !chosen.length} onClick={() => put(true)}>
          {o.agc.enabled ? '更新分配' : '投入 AGC'}
          <ArrowRight />
        </button>
      </div>
    </Modal>
  )
}
const courseIcons = [UtilityPole, Activity, Network, Factory, ClipboardCheck, History, CloudLightning, Earth]
export function Library(p: DialogProps) {
  const { catalog, start, busy, open, o } = p
  const [id, choose] = useState(o.course.id === 'exam' ? 'load' : o.course.id)
  const [model, setModel] = useState(o.profile.id),
    [snap, setSnap] = useState(catalog.snapshots.find((s) => s.name === o.snapshot)?.id ?? 'evening')
  const [seed, setSeed] = useState(20261224)
  const c = catalog.courses.find((c) => c.id === id)!,
    m = catalog.models.find((m) => m.id === model)!
  const setCourse = (k: string) => {
    choose(k)
    if (k === 'intertie') setModel('union')
  }
  return (
    <Modal title="演练中心" kicker="MISSION SELECT" close={() => open(null)} wide cls="library">
      <div className="libGrid">
        <div>
          <div className="between">
            <h3>选择任务</h3>
            <small>{catalog.courses.length} 项合成演练</small>
          </div>
          <div className="courseGrid">
            {catalog.courses.map((a, i) => {
              const Icon = courseIcons[i]
              return (
                <button
                  key={a.id}
                  onClick={() => setCourse(a.id)}
                  className={'course ' + (id === a.id ? 'pick' : '')}
                  aria-pressed={id === a.id}
                >
                  <Icon />
                  <div>
                    <b>{a.title}</b>
                    <span>
                      {a.area} · {time(a.duration)} · Lv.{a.level}
                    </span>
                  </div>
                  {id === a.id && <Check />}
                </button>
              )
            })}
          </div>
          <div className="brief">
            <h3>{c.title}</h3>
            <p>{c.brief}</p>
            <span>
              <Focus />
              {c.goal}
            </span>
          </div>
        </div>
        <div className="options">
          <h3>电网与工况</h3>
          <Field name="演练电网">
            <select
              value={model}
              onChange={(e) => {
                setModel(e.target.value)
                if (id === 'intertie' && e.target.value !== 'union') choose('outage')
              }}
            >
              {catalog.models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} · {m.buses.toLocaleString()} 母线
                </option>
              ))}
            </select>
          </Field>
          <div className="netSummary">
            <b>{m.type}</b>
            <p>{m.description}</p>
          </div>
          <Field name="初始快照">
            <select value={snap} onChange={(e) => setSnap(e.target.value)}>
              {catalog.snapshots.map((s) => (
                <option value={s.id} key={s.id}>
                  {s.name} · {s.timestamp.slice(11, 16)}
                </option>
              ))}
            </select>
          </Field>
          <Field name="场景种子">
            <input
              type="number"
              min="0"
              max="4294967295"
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value))}
            />
          </Field>
          <small>{offline ? '单文件版 · 本地练习' : '练习模式'} · 使用合成数据</small>
        </div>
      </div>
      <div className="modalFoot">
        {teacherRole(p) && (
          <button className="secondary" onClick={() => open('teacher')}>
            <GraduationCap />
            教员控制台
          </button>
        )}
        <button
          className="primary"
          disabled={busy || !Number.isInteger(seed) || seed < 0 || seed > 4294967295}
          onClick={() => start({ course: c.id, model, snapshot: snap, seed, mode: 'practice' })}
        >
          <Play />
          {busy ? '载入中' : '载入演练'}
        </button>
      </div>
    </Modal>
  )
}
function Guide({ o, open, run, busy, replay }: DialogProps) {
  return (
    <Modal
      title={o.course.title}
      kicker={o.mode === 'exam' ? 'ASSESSMENT' : 'MISSION BRIEF'}
      close={() => open(null)}
    >
      <p>{o.course.brief}</p>
      <div className="brief">
        <span>
          <Focus />
          {o.course.goal}
        </span>
      </div>
      {o.hint && (
        <>
          <h3>值班提示</h3>
          <p>{o.hint}</p>
          <ol className="steps">
            <li>空格切换运行和暂停，使用单步或 +30s 观察事件边界。</li>
            <li>点选线路或站点，核对状态。机组目标可拖动，线路两端分别控制。</li>
            <li>核对指令，记录理由，观察回执。确认告警不会消除故障。</li>
            <li>结束后查看越限时长、失供电量和教学条款，再从时间轴分支练习。</li>
          </ol>
        </>
      )}
      <div className="note">
        <Info />
        合成工况，仅作准静态稳态教学。恢复可行性未验证。
      </div>
      <div className="modalFoot">
        <button className="secondary" onClick={() => open('library')}>
          切换任务
        </button>
        <button
          className="primary"
          disabled={busy}
          onClick={() => {
            open(null)
            if (!replay && o.phase === 'paused') run('resume')
          }}
        >
          {o.phase === 'paused' && !replay ? '开始运行' : '返回驾驶舱'}
          <ArrowRight />
        </button>
      </div>
    </Modal>
  )
}
function Limits({ o, open }: DialogProps) {
  const s = o.summary
  return (
    <Modal title="模型与计算状态" kicker="SOLVER / QUASI-STATIC AC" close={() => open(null)}>
      <h3>
        {o.profile.name} · {o.profile.type}
      </h3>
      <p>
        {o.source} · {o.snapshot}
      </p>
      <div className="metrics">
        <Metric label="母线" value={num(o.profile.buses, 0)} />
        <Metric label="支路与母联" value={num(o.branchCount, 0)} />
        <Metric label="开关" value={num(o.switchCount, 0)} />
      </div>
      <div className="metrics">
        <Metric label="本次求解" value={num(s.elapsed)} unit="ms" />
        <Metric label="迭代次数" value={s.iterations} />
        <Metric label="平衡残差 MW" value={s.balance?.toExponential(2) ?? '—'} />
      </div>
      <p className={s.valid ? 'mint' : 'red'}>
        {s.valid ? '稀疏牛顿法已收敛' : s.error || '平衡超限'} · v{o.meterVersion} · 量测{' '}
        {clock(o, o.measuredAt)}
      </p>
      <p>
        无源岛 {s.islands} · 未验证孤岛 {s.unverified} · 供电未知 {num(s.unknown)} MW
      </p>
      <div className="divider" />
      <h3>运行边界</h3>
      <p>
        母线 {o.limits.vmin} – {o.limits.vmax} pu · 正常载流 {o.limits.thermal}% · 紧急 {o.limits.emergency}%
        持续 {o.limits.allowedSeconds}s 触发教学线路保护。外部交换 {num(s.external)} MW，限额 {o.boundary.min}{' '}
        – {o.boundary.max} MW。
      </p>
      <p>
        仅合成教学，未评估频率稳定、同期、暂态、短路、真实保护配合或 N-1。潮流收敛不代表满足全部安全约束。
      </p>
      <div className="modalFoot">
        <button className="primary" onClick={() => open('chart')}>
          查看运行趋势
        </button>
      </div>
    </Modal>
  )
}
export function Dialogs(p: DialogProps) {
  const { o, open, panel, filter: f, setFilter, busy, run, catalog } = p
  const close = () => open(null)
  switch (panel) {
    case 'confirm':
      return p.intent ? <Confirm {...p} intent={p.intent} /> : null
    case 'agc':
      return <AGCPanel {...p} />
    case 'library':
      return <Library {...p} />
    case 'guide':
      return <Guide {...p} />
    case 'limits':
      return <Limits {...p} />
    case 'teacher':
      return <Teacher {...p} />
    case 'identity':
      return <Identity {...p} />
    case 'ledger':
    case 'actions':
      return <Ledger {...p} />
    case 'report':
      return p.report ? <Results {...p} report={p.report} /> : null
    case 'archive':
      return <Archive {...p} />
    case 'net':
      return <Detail {...p} />
    case 'search':
      return <SearchBox {...p} />
    case 'chart':
      return <Charts {...p} />
    case 'reset':
    case 'finish': {
      const reset = panel === 'reset'
      return (
        <Modal
          title={reset ? '从初态重新练习？' : '结束本次演练？'}
          kicker={reset ? 'RESET' : 'FINISH'}
          close={close}
        >
          <p>
            {reset
              ? '保留当前存档，使用相同初态和外生事件创建新的练习分支。'
              : '将冻结操作记录并生成评价报告，未完成的指令停止执行。可从回放时刻另开练习。'}
          </p>
          <div className="metrics">
            <Metric label="演练用时" value={time(o.t)} />
            <Metric label="当前告警" value={o.alarms.length} />
            <Metric label="待执行" value={o.pending.length} />
          </div>
          <div className="modalFoot">
            <button className="secondary" onClick={close}>
              取消
            </button>
            <button className="primary" disabled={busy} onClick={() => (reset ? p.branch(0) : run('finish'))}>
              {reset ? '重新练习' : '确认结束'}
            </button>
          </div>
        </Modal>
      )
    }
    case 'layers':
      return (
        <Modal title="图层与筛选" kicker="DISPLAY" close={close}>
          <div className="formGrid">
            <Field name="区域">
              <select value={f.region} onChange={(e) => setFilter({ ...f, region: e.target.value })}>
                <option value="">全部区域</option>
                {[...new Set(o.network.buses.map((b) => b.region))].map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </Field>
            <Field name="主网电压">
              <select value={f.kv} onChange={(e) => setFilter({ ...f, kv: e.target.value })}>
                <option value="">全部等级</option>
                {[...new Set(o.network.buses.map((b) => b.kv))].map((k) => (
                  <option key={k} value={k}>
                    {k} kV
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <CheckField label="显示主网功率标签" value={f.flows} set={(v) => setFilter({ ...f, flows: v })} />
          <CheckField label="显示完整站点名称" value={f.labels} set={(v) => setFilter({ ...f, labels: v })} />
          <p>筛选只改变可见度。下级母线在站点的「区域接线」中查看。</p>
          <div className="modalFoot">
            <button
              className="secondary"
              onClick={() => {
                setFilter({ region: '', kv: '', labels: true, flows: true })
                p.home()
              }}
            >
              恢复默认
            </button>
            <button className="primary" onClick={close}>
              完成
            </button>
          </div>
        </Modal>
      )
    case 'settings':
      return (
        <Modal title="显示与帮助" kicker="TIDAL GRID / 01" close={close}>
          <CheckField label="启用动态潮流与环境动效" value={p.motion} set={p.setMotion} />
          <div className="divider" />
          <h3>操作方式</h3>
          <p>
            点选节点控制设备，点选导线核对两端状态。拖动平移，滚轮缩放。按 / 搜索，空格控制运行，句号单步。
          </p>
          <p>
            电源与外部交换正值表示注入。线路箭头由首末端功率决定，亮绿为正常、琥珀为重载、红色为越限或故障，虚线为断开。暂停时箭头只表示最近解的流向。
          </p>
          <h3>数据与存档</h3>
          <p>
            {catalog.persistent
              ? offline
                ? '本地练习记录保存在当前浏览器，移动 HTML 或清除站点数据可能无法找回。'
                : '当前身份的操作记录保存在训练服务中。'
              : '未获得本地存储权限，关闭页面会丢失本次练习。'}{' '}
            无生产控制通道。
          </p>
          <div className="modalFoot">
            <button className="secondary" onClick={() => open('limits')}>
              模型精度
            </button>
            <button className="primary" onClick={() => open('guide')}>
              任务简报
            </button>
          </div>
        </Modal>
      )
    default:
      return null
  }
}
