import { locale } from './i18n/locale'
import { Repository } from './i18n/Links'
import { ProvincePicker } from './ProvincePicker'
import { Territory, Orientation, localName } from './Territory'
import { Stars, Milestones } from './Milestones'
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
  type View,
} from './ui'
import { call, hosted, offline } from './client'
import { Range } from './Inspector'
import { Oscillations } from './Oscillations'
import { TrainingCenter } from './TrainingCenter'
import { QuickSwitch } from './QuickSwitch'
import { Dispatch } from './Dispatch'
import { canDispatch } from '../../engine/authority'
import { Teacher, Identity } from './Teacher'
import { Archive, Results, Ledger } from './Results'
import { Detail, SearchBox, Charts } from './Explore'

type Filter = { region: string; kv: string; flows: boolean; labels: boolean }
export type DialogProps = BaseProps & {
  panel: Panel
  area: string
  showGeography: (id: string) => void
  showProvince: (index: number) => void
  provinceTask: (index: number) => void
  libraryDesk?: string
  view: View
  selected: string
  intent?: Intent
  drafting: boolean
  busy: boolean
  readOnly: boolean
  zone: string
  group: string
  focusedAsset: string
  replay: boolean
  start: (options: Create, director?: Director, initial?: View) => void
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
  audio: boolean
  toggleAudio: () => void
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
                : i.kind === 'voltage' && unit
                  ? '原目标 ' +
                    num(unit.voltageTarget ?? unit.vm, 3) +
                    ' pu · 无功 ' +
                    num(unit.q) +
                    ' Mvar，限幅后电压可能偏离目标'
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
      {o.canStudy && (
        <div className="preview">
          <button aria-busy={pending} disabled={pending || busy} onClick={preview}>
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
          aria-busy={busy}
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
function AGCPanel({ o, order, readOnly, open, drafting }: DialogProps) {
  const [weights, set] = useState({ ...o.agc.weights }),
    [mw, change] = useState(o.agc.mw)
  const local = o.units.filter((g) => canDispatch(o.authority, g.id))
  const chosen = local.filter((g) => weights[g.id] > 0 && g.connected && !g.lock)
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
        {!local.length && <div className="note">本席无可调机组。</div>}
        {local.map((u) => (
          <div key={u.id} className="between">
            <CheckField
              label={u.name}
              disabled={readOnly || ((!u.connected || !!u.lock) && !weights[u.id])}
              value={weights[u.id] > 0}
              set={(enabled) => set({ ...weights, [u.id]: enabled ? u.weight || 1 : 0 })}
            />
            <small>
              {num(u.p)} / {num(u.cap, 0)} MW
            </small>
            <input
              aria-label={u.name + '参与系数'}
              type="number"
              disabled={readOnly || !u.connected || !!u.lock}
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
          {drafting ? '编入方案' : o.agc.enabled ? '更新分配' : '投入 AGC'}
          <ArrowRight />
        </button>
      </div>
    </Modal>
  )
}
function Guide({ o, area, open, run, busy, replay }: DialogProps) {
  return (
    <Modal
      title={o.course.title}
      kicker={o.mode === 'exam' ? 'ASSESSMENT' : 'MISSION BRIEF'}
      close={() => open(null)}
    >
      {o.authority?.lead !== 'N' && <Orientation name={localName(o, o.authority?.prefix ?? area)} />}
      <p>{o.course.brief}</p>
      <div className="brief">
        <span>
          <Focus />
          {o.course.goal}
        </span>
      </div>
      {o.mission && <Milestones goal={o.mission} />}
      {o.hint && (
        <details className="mentor">
          <summary>调度提示 · 主动求助</summary>
          {o.mission?.hint && <p>{o.mission.hint}</p>}
          <p>{o.hint}</p>
          <ol className="steps">
            <li>空格切换运行和暂停，使用单步或 +30s 观察事件边界。</li>
            <li>在底部拟令。拖动电厂到另一座电厂可调配出力。拖动指令换序，对比方案 A、B。</li>
            <li>核对指令，记录理由，观察回执。确认告警不会消除故障。</li>
            <li>结束后查看越限时长、失供电量和教学条款，再从时间轴分支练习。</li>
          </ol>
        </details>
      )}
      <div className="note">
        <Info />
        合成工况，仅作准静态稳态教学。恢复可行性未验证。
      </div>
      <div className="modalFoot">
        {!replay && o.mode === 'practice' && o.phase === 'paused' && (
          <button className="secondary" onClick={() => open(null)}>
            保持暂停
          </button>
        )}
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
    case 'waves':
      return <Oscillations {...p} />
    case 'provinces':
      return <ProvincePicker {...p} />
    case 'territory':
      return <Territory {...p} />
    case 'dispatch':
      return <Dispatch {...p} />
    case 'confirm':
      return p.intent ? <Confirm {...p} intent={p.intent} /> : null
    case 'agc':
      return <AGCPanel {...p} />
    case 'library':
    case 'emergency':
      return <TrainingCenter {...p} />
    case 'quick':
      return o.mode === 'practice' && !p.replay ? <QuickSwitch {...p} /> : null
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
          {!reset && o.mission && (
            <div className="shiftWarning">
              <Stars value={o.mission.stars} items={o.mission.items} />
              <span>
                <strong>现在结束，本关未通关。</strong> 已得星会保留。距自动交班还有{' '}
                {time(Math.max(0, o.duration - o.t))}，取消后可继续值守。
              </span>
            </div>
          )}
          <div className="modalFoot">
            <button className="secondary" onClick={close}>
              取消
            </button>
            <button
              className="primary"
              aria-busy={busy}
              disabled={busy}
              onClick={() => (reset ? p.branch(0) : run('finish'))}
            >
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
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </Field>
            <Field name="母线电压等级">
              <select value={f.kv} onChange={(e) => setFilter({ ...f, kv: e.target.value })}>
                <option value="">全部等级</option>
                {p.view === 'all' && <option value="core">仅骨干</option>}
                {[
                  ...new Set([
                    ...o.network.buses.map((b) => b.kv),
                    ...(p.view === 'all' && o.profile.buses > o.network.buses.length
                      ? [o.areas.length ? 110 : ['valley', 'ridge'].includes(o.profile.id) ? 110 : 35]
                      : []),
                  ]),
                ].map((k) => (
                  <option key={k} value={k}>
                    {k} kV
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <CheckField label="显示主网功率标签" value={f.flows} set={(v) => setFilter({ ...f, flows: v })} />
          <CheckField label="显示完整站点名称" value={f.labels} set={(v) => setFilter({ ...f, labels: v })} />
          <p>
            筛选只改变显示。全网图中，菱形标出下级进线，虚线表示开关断开。选中环网内的母线或线路可高亮上级接入，点定位可一起查看。
          </p>
          <p>
            按电压筛选会隐藏跨电压连接。缩小时部分名称自动隐藏，放大后可看更多。沙盘和单线图显示骨干站点。
          </p>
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
        <Modal title="显示与帮助" kicker="TIDAL GRID / PUBLIC BETA 01" close={close}>
          <Repository full />
          <CheckField
            label={locale() === 'en' ? 'Sound effects' : '音效'}
            value={p.audio}
            set={p.toggleAudio}
          />
          <CheckField label="启用动态潮流与环境动效" value={p.motion} set={p.setMotion} />
          <div className="divider" />
          <h3>操作方式</h3>
          <p>
            点选站点或导线，在底部拟令。拖动电厂至另一座电厂，调配两台机组的出力。空白处拖动平移，滚轮缩放。按
            / 搜索，空格控制运行，句号单步。
          </p>
          <p>
            电源与外部交换正值表示注入。线路箭头由首末端功率决定，亮绿为正常、琥珀为重载、红色为越限或故障，虚线为断开。暂停时箭头只表示最近解的流向。
          </p>
          <p>
            在支持调压的机组上切换「有功 /
            电压」。有功目标按爬坡率跟踪。机端电压目标在延时后参与交流计算，无功达到上限或下限时，请核对实测电压和末端越限。
          </p>
          <h3>任务与班次</h3>
          <p>
            一个班次就是一局演练。续玩沿用原班次，重新开局或从复盘分支练习会另存一局。可在复盘档案中找回。
          </p>
          <p>
            专属任务取材于本区网架，共训可以换区对照，综合处置要求兼顾多项变化。复杂度标注场景本身的要求。跟班、标准、极限决定本局的时限、追加故障和用令约束。
          </p>
          <h3>数据与存档</h3>
          <p>
            {catalog.persistent
              ? hosted
                ? '练习记录只保存在当前浏览器和域名下。换设备、换域名或清理站点数据前，请在复盘档案中导出备份。'
                : offline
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
