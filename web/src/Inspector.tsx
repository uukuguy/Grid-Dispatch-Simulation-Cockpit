import { EventStrip } from './Hud'
import { deskContext, provinceMeasurements } from './province'
import { tierNames } from '../../engine/difficulty'
import { Stars, TaskPrompt, StageCount } from './Milestones'
import { PlanBoard, type Plans } from './Plans'
import { blocked } from '../../engine/authority'
import { call } from './client'
import type { NetworkPage } from '../../engine/instruments'
import { useState, useEffect, useLayoutEffect, type CSSProperties } from 'react'
import {
  Activity,
  PanelRight,
  Bell,
  ListChecks,
  ScanLine,
  ArrowRight,
  ArrowLeft,
  ArrowUpRight,
  ArrowDownRight,
  ChevronRight,
  CircleCheck,
  Clock3,
  Crosshair,
  Ellipsis,
  Flag,
  Hourglass,
  Info,
  Minus,
  Plus,
  SlidersHorizontal,
  TriangleAlert,
  Waypoints,
  Zap,
  Settings2,
  RadioTower,
  LockKeyhole,
  Power,
  Wind,
  Target,
  ChartNoAxesCombined,
} from 'lucide-react'
import type { Live } from '../../engine/runtime'
import type { Intent } from '../../engine/commands'
import type { EdgeView } from '../../engine/instruments'
import {
  Metric,
  Plot,
  IconButton,
  nodeTitle,
  pictures,
  generatorPicture,
  busMap,
  num,
  time,
  toneFor,
  lineStatus,
  nameOf,
  splitId,
  prefix,
  intentText,
  type Panel,
  type View,
} from './ui'

type Props = {
  plans: Plans
  study: () => void
  issue: (i: Intent) => void
  busy: boolean
  showDevice: () => void
  o: Live
  area: string
  view: View
  showProvince: (index: number) => void
  provinceTask: (index: number) => void
  replay: boolean
  selected: string
  select: (id: string) => void
  open: (p: Panel) => void
  order: (i: Intent) => void
  readOnly: boolean
  net: (id: string, group?: string, asset?: string) => void
}
export function Range({
  value,
  min,
  max,
  step = 1,
  set,
  disabled,
  unit = 'MW',
}: {
  value: number
  min: number
  max: number
  step?: number
  set: (n: number) => void
  disabled: boolean
  unit?: string
}) {
  const digits = step < 0.01 ? 3 : 0
  const scale = digits ? 1000 : 100
  const adjust = (n: number) => set(Math.min(max, Math.max(min, Math.round(n * scale) / scale)))
  return (
    <div className="range">
      <div className="rangeSteps">
        <IconButton title="降低目标" disabled={disabled || value <= min} onClick={() => adjust(value - step)}>
          <Minus />
        </IconButton>
        <label>
          <input
            aria-label="目标值"
            type="number"
            min={min}
            max={max}
            step="any"
            disabled={disabled}
            value={Math.round(value * scale) / scale}
            onChange={(e) => set(Number(e.target.value))}
            onBlur={() => adjust(value)}
          />
          {unit}
        </label>
        <IconButton title="提高目标" disabled={disabled || value >= max} onClick={() => adjust(value + step)}>
          <Plus />
        </IconButton>
      </div>
      <input
        aria-label="拖动调节目标"
        style={{ '--progress': (100 * (value - min)) / (max - min || 1) + '%' } as CSSProperties}
        type="range"
        step={step}
        min={min}
        max={max}
        disabled={disabled}
        value={value}
        onChange={(e) => adjust(Number(e.currentTarget.value))}
      />
      <div className="ends">
        <span>
          {num(min, digits)} {unit}
        </span>
        <span>
          {num(max, digits)} {unit}
        </span>
      </div>
    </div>
  )
}
type Regulator = Live['units'][number]
function qLimit(u: Regulator) {
  return u.q == null ? '无功待核' : u.q >= u.qmax - 1e-5 ? '无功上限' : u.q <= u.qmin + 1e-5 ? '无功下限' : ''
}
export function UnitMode({ active, toggle }: { active: boolean; toggle: (v: boolean) => void }) {
  return (
    <div className="unitMode" role="group" aria-label="机组调节方式">
      <button aria-pressed={!active} onClick={() => toggle(false)}>
        有功
      </button>
      <button aria-pressed={active} onClick={() => toggle(true)}>
        电压
      </button>
    </div>
  )
}

export function VoltageEditor({
  o,
  unit,
  readOnly,
  order,
  drafting,
  deck = false,
}: {
  o: Live
  unit: Regulator
  readOnly: boolean
  order: (i: Intent) => void
  drafting: boolean
  deck?: boolean
}) {
  const target = unit.voltageTarget ?? unit.vm
  const [entry, setEntry] = useState<{ target: number; value: number }>()
  const band = unit.voltageControl
  if (!band) return null
  const value = entry?.target === target ? entry.value : target
  const measurement = o.network.buses.find((b) => b.id === unit.bus)?.vm
  const limit = qLimit(unit)
  const lock =
    blocked(o.authority, unit.id) ||
    unit.lock ||
    (!unit.online
      ? '设备离线'
      : !unit.connected
        ? '孤岛未验证'
        : !o.summary.valid
          ? '电压待核'
          : o.pending.some((a) => a.command.intent.target === unit.id)
            ? '指令待执行'
            : '')
  const disabled = readOnly || !!lock
  const control = (
    <Range
      min={band.min}
      max={band.max}
      step={0.001}
      unit="pu"
      value={value}
      set={(v) => setEntry({ target, value: v })}
      disabled={disabled}
    />
  )
  const submit = (
    <button
      className={'primary' + (deck ? ' send' : '')}
      disabled={disabled || value === target || value < band.min || value > band.max}
      onClick={() => order({ kind: 'voltage', target: unit.id, pu: value })}
    >
      {lock ? (
        <>
          <LockKeyhole />
          <span>{lock}</span>
        </>
      ) : (
        <>
          <Zap fill="currentColor" />
          {drafting ? '编入方案' : '下达指令'}
        </>
      )}
    </button>
  )
  const stats = (
    <>
      <span>
        目标 <b>{num(target, 3)} pu</b>
      </span>
      <span>
        实测 <b>{num(measurement, 3)} pu</b>
      </span>
      <span className={limit ? 'amber' : ''}>
        {limit || '无功'} <b>{num(unit.q)} Mvar</b>
      </span>
      <span>
        延时 <b>{unit.delay} s</b>
      </span>
    </>
  )
  if (deck)
    return (
      <>
        <div className="powerControl">
          {control}
          {submit}
        </div>
        <div className="controlInfo voltageInfo">{stats}</div>
      </>
    )
  return (
    <>
      <div className="miniGrid">{stats}</div>
      <div className="edit">
        <div className="editLabel">
          <strong>机端电压目标</strong>
          <span>pu</span>
        </div>
        {control}
      </div>
      <p>
        无功范围 {num(unit.qmin)} 至 {num(unit.qmax)} Mvar。达到限值后，实测电压可能偏离目标。
      </p>
      {submit}
    </>
  )
}

export function SwitchButtons({
  edge: e,
  order,
  readOnly,
  o,
}: {
  edge: EdgeView
  order: Props['order']
  readOnly: boolean
  o: Live
}) {
  if (e.kind === 'transformer')
    return (
      <div className="note">
        <Info />
        当前主变未建模分接头及调压控制。
      </div>
    )
  return (
    <div className="breakers">
      {e.positions.slice(0, e.kind === 'coupler' ? 1 : 2).map((closed, i) => {
        const id = e.kind === 'coupler' ? e.id : e.id + (i ? ':T' : ':F')
        const title = e.kind === 'coupler' ? '母联断路器' : i ? '末端断路器' : '首端断路器'
        const locked = blocked(o.authority, id) || e.locks[i] || (!closed && e.unavailable ? '故障闭锁' : '')
        const pending = o.pending.find((p) => p.command.intent.target === id)
        return (
          <div className="breaker" key={id}>
            <div>
              <strong>{title}</strong>
              <small>
                {id} · {closed ? '合位' : '分位'} {locked}
              </small>
            </div>
            <button
              className={closed ? 'warningButton' : 'primary'}
              disabled={readOnly || !!locked || !!pending}
              title={locked || title}
              onClick={() => order({ kind: 'switch', target: id, closed: !closed })}
            >
              {pending ? (
                '执行中'
              ) : locked ? (
                <>
                  <LockKeyhole />
                  闭锁
                </>
              ) : (
                <>
                  <Power />
                  {closed ? '分闸' : '合闸'}
                </>
              )}
            </button>
          </div>
        )
      })}
    </div>
  )
}
function Links({ o, items, select }: { o: Live; items: EdgeView[]; select: Props['select'] }) {
  return (
    <div className="links">
      {items.map((e) => (
        <button key={e.id} onClick={() => select(e.id)}>
          <span>
            <i className={e.unavailable ? 'red' : toneFor(e.loading)} />
            {e.name.split(' · ').at(-1)}
          </span>
          <span>
            {e.kind === 'coupler' || !e.positions.every(Boolean) || e.unavailable
              ? lineStatus(e)
              : num(e.loading) + '%'}
            <ChevronRight />
          </span>
        </button>
      ))}
    </div>
  )
}
function Province({
  o,
  index,
  select,
  showProvince,
}: Pick<Props, 'o' | 'select' | 'showProvince'> & { index: number }) {
  const area = o.areas[index]
  if (!area) return null
  const {
    units,
    demand,
    generation: production,
    unserved,
    transfer: imported,
    reserve,
  } = provinceMeasurements(o, index)
  return (
    <div className="areaInspector">
      <button
        className="areaTitle"
        onClick={() => showProvince(index)}
        title={'查看' + area.name + '电网 · 保留当前任务'}
      >
        <b>{area.name}</b>
        <span>{deskContext(o, index).role}</span>
        <span className="areaArrow">查看电网</span>
        <ArrowUpRight size={17} />
      </button>
      <div className="metrics">
        <Metric label="区内负荷" value={num(demand, 0)} unit="MW" />
        <Metric label="区内出力" value={num(production, 0)} unit="MW" />
        <Metric label="上调备用" value={num(reserve, 0)} unit="MW" />
      </div>
      <div className="miniGrid">
        <span>
          本区{imported == null ? '交换' : imported <= 0 ? '受入' : '送出'}{' '}
          <b>{num(imported == null ? null : Math.abs(imported))} MW</b>
        </span>
        <span>
          失供 <b>{num(unserved)} MW</b>
        </span>
      </div>
      <div className="links">
        {units.map((u) => (
          <button key={u.id} onClick={() => select(u.id)}>
            <span>
              <i className={u.connected ? 'mint' : 'red'} />
              {u.name.split(' · ').at(-1)}
            </span>
            <span>
              {num(u.p, 0)} MW <ChevronRight />
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
function sectionPower(o: Live, id: string, sign: number) {
  const edge = o.network.edges.find((e) => e.id === id)
  const value = edge
    ? edge.unavailable || !edge.positions.every(Boolean)
      ? 0
      : edge.p
    : o.dc.find((d) => d.id === id)?.p
  return value == null || !o.summary.valid ? null : value * sign
}
function TransferLinks({ o, select, selected }: Pick<Props, 'o' | 'selected' | 'select'>) {
  return (
    <div className="transferLinks">
      <strong>
        监视断面 <small>MW</small>
      </strong>
      {o.sections.map((s) => (
        <button key={s.id} onClick={() => select(s.id)} className={selected === s.id ? 'active' : ''}>
          <span>{s.name}</span>
          <span className={toneFor(s.flow == null ? null : Math.abs(s.flow), s.limit)}>
            {num(s.flow, 0)} <small>/ {num(s.limit, 0)}</small> <ChevronRight />
          </span>
          <i
            className={toneFor(s.flow == null ? null : Math.abs(s.flow), s.limit)}
            style={{ width: (s.flow == null ? 0 : Math.min(100, (Math.abs(s.flow) / s.limit) * 100)) + '%' }}
          />
        </button>
      ))}
    </div>
  )
}
export function Inspector({
  plans,
  study,
  issue,
  busy,
  showDevice,
  o,
  selected,
  select,
  open,
  order,
  readOnly,
  net,
  area,
  view,
  showProvince,
  provinceTask,
  replay,
}: Props) {
  const localIndex = o.areas.length && (view === 'scene' || view === 'wiring') ? Number(area[1] ?? '0') : -1
  const local = localIndex >= 0 ? deskContext(o, localIndex) : undefined
  const drillDown = local && !local.own
  const allowTask = drillDown && !replay && o.mode !== 'exam'
  const parent = o.authority?.label ?? '演练'
  const assist = o.areas.find((a) => o.authority?.desks.includes(a.id))

  const key = splitId(selected)
  const unit = o.units.find((u) => u.id === selected || u.bus === selected)
  const bus = unit?.bus ?? selected
  const gid = selected.match(/^(?:T|F)?((?:A\d+-)?B\d+D\d+)/)?.[1]
  const [district, showDistrict] = useState<NetworkPage & { version: number; episode: string }>()
  const [problem, detailsError] = useState('')
  useEffect(() => {
    if (!gid) return
    let active = true
    detailsError('')
    void call<NetworkPage & { version: number }>('detail', o.id, { group: gid, v: o.version })
      .then((p) => {
        if (active) showDistrict({ ...p, episode: o.id })
      })
      .catch((e) => {
        if (active) detailsError(e.message)
      })
    return () => {
      active = false
    }
  }, [o.version, o.id, gid])
  const detail =
    gid && district?.episode === o.id && district.version === o.version && district.id === gid
      ? district
      : undefined
  const page = detail ?? o.network
  const feed =
    detail &&
    detail.edges.find((e) => e.kind === 'transformer' && (e.from === detail.zone || e.to === detail.zone))
  const upstream = detail && nameOf(o, detail.zone).split(' · ').at(-1)
  const b = page.buses.find((x) => x.id === bus)
  const e = page.edges.find((x) => x.id === selected)
  const dc = o.dc.find((d) => d.id === selected)
  const section = o.sections.find((x) => x.id === selected)
  const prov = selected.match(/^T?U(\d)$/)?.[1]
  const known = b || e || dc
  const asset = unit || dc
  const isAgc = unit && o.agc.enabled && o.agc.weights[unit.id] > 0
  const [value, set] = useState(asset?.target ?? 0)
  const [voltage, setVoltage] = useState(false)
  useLayoutEffect(() => setVoltage(false), [o.id, selected])
  const [details, toggle] = useState(false)
  useLayoutEffect(() => {
    set(asset?.target ?? 0)
  }, [o.id, selected, asset?.target, plans.editing, plans.single])
  const zone =
    detail && b
      ? {
          demand: b.demand,
          unknown: b.supply === 2,
          unserved: b.supply === 0 ? b.demand : 0,
          count: 1,
          groups: 0,
        }
      : o.zones[bus]
  const linked = page.edges.filter((l) => l.from === bus || l.to === bus)
  const coupler = linked.find((l) => l.kind === 'coupler')
  const targetEdge = e && e.kind !== 'transformer' ? e : !asset ? coupler : undefined
  const targetId = asset?.id ?? targetEdge?.id ?? selected
  const pending = o.pending.find((a) => a.command.intent.target.split(':')[0] === targetId)
  const lock =
    blocked(o.authority, targetId) ||
    asset?.lock ||
    (!asset?.online
      ? '设备离线'
      : unit && !unit.connected
        ? '孤岛未验证'
        : isAgc
          ? '简化 AGC 控制中'
          : pending
            ? '指令待执行'
            : '')
  // Both breakers can be closed on a feeder whose parent has lost supply.
  const supplyEnds =
    e && !e.unavailable && e.positions.every(Boolean)
      ? [e.from, e.to].map(
          (id) => (page.buses.find((b) => b.id === id) ?? o.network.buses.find((b) => b.id === id))?.supply
        )
      : []
  const quality =
    o.measuredAt !== o.t
      ? '延迟 ' + (o.t - o.measuredAt) + ' s'
      : b?.missing
        ? '缺测'
        : !o.summary.valid
          ? '未知'
          : section
            ? section.flow == null
              ? '未知'
              : Math.abs(section.flow) > section.limit
                ? '断面超限'
                : '限额内'
            : !b && e?.unavailable
              ? '故障退出'
              : b?.supply === 0 || supplyEnds.includes(0)
                ? '失电'
                : b?.supply === 2 || supplyEnds.includes(2)
                  ? '孤岛未验证'
                  : asset && !asset.online
                    ? '已退出'
                    : e
                      ? lineStatus(e)
                      : '运行中'
  const title =
    (gid ? known?.name : (known?.name ?? section?.name)?.split(' · ').at(-1)) ??
    (gid ? '同步量测中' : '监视断面')
  const go = () => open('chart')
  const assoc = o.alarms.find(
    (a) => a.acked === null && (a.target === selected || a.target === bus || a.target === targetId)
  )
  const idPic = unit
    ? generatorPicture(unit.type)
    : /^U/.test(bus) || splitId(bus) === 'B9'
      ? 'B9'
      : b?.critical
        ? 'B7'
        : /工业|产业|园区|制造|钢铁/.test(title ?? '')
          ? 'B8'
          : coupler
            ? 'B4'
            : 'B3'
  const latest = o.receipts.find((a) => a.command.intent.target.split(':')[0] === targetId)
  const unread = o.alarms.filter((a) => a.acked === null).length
  const commandName = asset?.name ?? targetEdge?.name ?? title
  const authorized = blocked(o.authority, targetId)
  const related =
    e?.kind === 'transformer'
      ? page.edges.filter(
          (l) => l.kind !== 'transformer' && [e.from, e.to].some((id) => l.from === id || l.to === id)
        )
      : linked
  const actionLabel = dc
    ? '直流计划'
    : unit
      ? '有功调节'
      : targetEdge?.kind === 'line'
        ? '线路操作'
        : targetEdge
          ? '母联操作'
          : '调度对象'
  const rampTime = asset && asset.p != null ? Math.ceil(Math.abs(value - asset.p) / asset.ramp) : 0
  const budget = o.mission?.budget
  const min = unit?.min ?? 0
  const disabled = readOnly || !!lock
  return (
    <>
      <section className="controlDeck" aria-label="调度主控区">
        <section className={'mission ' + (budget ? 'timed' : '')}>
          <div className="missionTitle">
            <span>
              <Crosshair size={16} />
              {drillDown
                ? parent + '任务 · ' + local.region.name + local.role
                : o.authority?.lead === 'N'
                  ? '总调度席任务 · ' + (assist ? assist.name + '协同' : '跨区通道')
                  : parent + '任务'}
            </span>
            {o.mission && (
              <button
                className="compactRules"
                onClick={() => open(o.mission?.complete || o.mission?.handover.early ? 'report' : 'guide')}
              >
                {o.mission.complete || o.mission.handover.early ? '演练报告' : '三星通关条件'}{' '}
                <ChevronRight size={12} />
              </button>
            )}
            {allowTask ? (
              <button
                className="changeDesk"
                title={'另开' + local.region.name + '区域演练'}
                onClick={() => provinceTask(localIndex)}
              >
                {local.region.name}区域任务 <ChevronRight />
              </button>
            ) : !replay && o.mode === 'practice' ? (
              <button
                className="quickEntry"
                aria-haspopup="dialog"
                onClick={() => open('quick')}
                title={'只切换' + parent + '任务，保留难度与电网范围'}
              >
                切换任务 <ChevronRight />
              </button>
            ) : null}
          </div>
          <div className="missionMain">
            <h2>{o.course.title}</h2>
            {o.mission && o.mission.training.tier !== 'standard' && (
              <em className="tierTag" data-tier={o.mission.training.tier}>
                {tierNames[o.mission.training.tier]}
                {!budget && o.mission.training.orders
                  ? ' · ' + o.mission.used + '/' + o.mission.training.orders + ' 令'
                  : ''}
              </em>
            )}
            {o.mission ? (
              <button className="starsButton" onClick={() => open('guide')} title="查看练习进度">
                <StageCount goal={o.mission} />
                <Stars value={o.mission.stars} items={o.mission.items} />
              </button>
            ) : (
              <div className={'difficulty l' + o.course.level} title={'难度 ' + o.course.level + ' / 5'}>
                {[1, 2, 3, 4, 5].map((i) => (
                  <i className={i <= o.course.level ? 'lit' : ''} key={i} />
                ))}
              </div>
            )}
          </div>
          {drillDown && o.mode !== 'exam' ? (
            <p className="localPurpose">{local.purpose}</p>
          ) : o.mission ? (
            <TaskPrompt o={o} open={open} />
          ) : (
            <p>{o.course.goal}</p>
          )}
          {budget && (
            <button
              className={'riskClock ' + (budget.spent ? 'spent' : budget.exposed ? 'ticking' : '')}
              onClick={() => open('guide')}
              aria-label="查看风险与用令限额"
            >
              <span>
                风险 {budget.exposure}/{budget.riskSeconds}s
              </span>
              <i>
                <b style={{ width: Math.min(100, (budget.exposure * 100) / budget.riskSeconds) + '%' }} />
              </i>
              <span>
                {budget.used}/{budget.orders} 令
              </span>
            </button>
          )}
          <div
            className="missionTrack"
            role="progressbar"
            aria-label="值守时间"
            aria-valuemin={0}
            aria-valuemax={o.duration}
            aria-valuenow={o.t}
          >
            <div style={{ width: (100 * o.t) / o.duration + '%' }} />
          </div>
          <div className="missionFoot">
            <span>
              <Clock3 />
              剩余 {time(Math.max(0, o.duration - o.t))} <i>/</i> {time(o.duration)}
            </span>
            <button onClick={() => open('guide')}>
              <Info /> {o.hint ? '任务简报' : '考核说明'}
            </button>
          </div>
        </section>

        {plans.active && !plans.editing ? (
          <PlanBoard {...{ o, plans, busy, select, open, study, issue, showDevice }} />
        ) : (
          <section
            className={'directControl ' + (plans.active ? 'composing' : '')}
            aria-label="当前调度对象"
            data-target={targetId}
          >
            <div className="targetTitle">
              {plans.enabled && (
                <button
                  aria-label="返回调度方案"
                  className="backToPlan"
                  onClick={() => {
                    plans.edit(false)
                    plans.direct(false)
                  }}
                >
                  <ArrowLeft />
                  方案{plans.active ? (plans.lane === 0 ? ' A' : ' B') : ''}
                </button>
              )}
              {unit?.voltageControl ? (
                <UnitMode active={voltage} toggle={setVoltage} />
              ) : (
                <span className="controlKind">
                  <Settings2 />
                  {actionLabel}
                </span>
              )}
              <strong title={commandName}>{commandName}</strong>
              <small>{targetId}</small>
              {assoc ? (
                <button
                  className="attention"
                  title={assoc.text}
                  disabled={readOnly}
                  onClick={() => order({ kind: 'ack', target: assoc.id })}
                >
                  <TriangleAlert />
                  确认告警
                </button>
              ) : pending ? (
                <span className="controlResult amber">
                  <Clock3 />
                  已受理 · {time(pending.due!)} 生效
                </span>
              ) : voltage && unit?.voltageControl ? (
                <span className="compactVoltage" aria-label="实测机端电压">
                  实测 {num(o.network.buses.find((item) => item.id === unit.bus)?.vm, 3)} pu
                </span>
              ) : latest ? (
                <button
                  className={'controlResult ' + (latest.status === 'executed' ? 'mint' : 'amber')}
                  title={latest.message}
                  onClick={() => open('actions')}
                >
                  <CircleCheck />
                  {latest.message}
                </button>
              ) : asset ? (
                <span className="controlResult">当前 {num(asset.p)} MW</span>
              ) : null}
              <button className="showDevice" aria-label="查看设备属性" onClick={showDevice}>
                <PanelRight />
                属性
              </button>
            </div>
            {unit?.voltageControl && voltage ? (
              <VoltageEditor
                deck
                key={unit.id}
                o={o}
                unit={unit}
                readOnly={readOnly}
                order={order}
                drafting={plans.active}
              />
            ) : asset ? (
              <>
                <div className="powerControl">
                  <Range value={value} min={min} max={asset.cap} set={set} disabled={disabled} />
                  <button
                    className="primary send"
                    disabled={disabled || value === asset.target || value < min || value > asset.cap}
                    title={lock || (plans.active ? '拟定 ' : '核对并下达 ') + commandName + ' 有功目标'}
                    onClick={() => order({ kind: unit ? 'generator' : 'dc', target: targetId, mw: value })}
                  >
                    {lock ? (
                      <>
                        <LockKeyhole />
                        <span>{lock}</span>
                      </>
                    ) : (
                      <>
                        <Zap fill="currentColor" />
                        {plans.active ? '编入方案' : '下达指令'}
                      </>
                    )}
                  </button>
                </div>
                <div className="controlInfo">
                  <span>
                    原目标 <b>{num(asset.target)} MW</b>
                  </span>
                  {value !== asset.target && (
                    <strong className="mint">
                      {value > asset.target ? '+' : ''}
                      {num(value - asset.target)} MW
                    </strong>
                  )}
                  <span>爬坡 {num(asset.ramp)} MW/s</span>
                  <span>延时 {asset.delay} s</span>
                  {value !== asset.target && asset.p != null && (
                    <span>预计约 {rampTime + asset.delay} s 到位</span>
                  )}
                </div>
              </>
            ) : targetEdge ? (
              <SwitchButtons edge={targetEdge} order={order} readOnly={readOnly} o={o} />
            ) : (
              <div className="watchActions">
                <span>
                  {problem ||
                    authorized ||
                    (section
                      ? '监视断面 · 选择成员通道'
                      : gid && !detail
                        ? '同步量测中'
                        : '仅监视 · 选择关联设备')}
                </span>
                {prov !== undefined ? (
                  <button onClick={() => showProvince(Number(prov))}>
                    查看{o.areas[Number(prov)]?.name}电网 <ChevronRight />
                  </button>
                ) : (
                  (section
                    ? section.terms.map((t) => t.edge)
                    : feed && detail
                      ? [
                          feed.id === selected ? detail.zone : feed.id,
                          ...related.filter((q) => q.id !== feed.id).map((q) => q.id),
                        ]
                      : related.map((q) => q.id)
                  )
                    .slice(0, 3)
                    .map((id) => (
                      <button key={id} onClick={() => select(id)}>
                        {feed && (id === feed.id || id === detail?.zone)
                          ? id === feed.id
                            ? '查看进线'
                            : '上级站'
                          : nameOf(o, id).split(' · ').at(-1)}
                        <ChevronRight />
                      </button>
                    ))
                )}
              </div>
            )}
          </section>
        )}
        <section className="deckButtons" aria-label="主控操作">
          <button
            className="commandOpen"
            title="调度指令 (C)"
            aria-label="调度指令"
            onClick={() => open('dispatch')}
          >
            <ListChecks />
            <span>调度指令</span>
            <kbd>C</kbd>
          </button>
          <button className="agcLink" aria-label="简化 AGC" onClick={() => open('agc')}>
            <SlidersHorizontal />
            AGC <span className={o.agc.enabled ? 'mint' : ''}>{o.agc.enabled ? '已投入' : '未投入'}</span>
          </button>
          <button onClick={() => open('actions')} title="操作记录" aria-label="操作记录">
            <Hourglass />
            {o.pending.length ? '待执行 ' + o.pending.length : '操作记录'}
          </button>
          <button
            className={unread ? 'alertAction' : ''}
            onClick={() => open('ledger')}
            aria-label="告警和事件"
          >
            <Bell />
            告警 <b>{unread}</b>
          </button>
        </section>
      </section>
      <aside className="side" aria-label="设备属性与事件">
        <section className="device">
          <div className="deviceCap">
            <span>
              <ScanLine />
              设备属性
            </span>
            <button onClick={go}>
              <Activity />
              运行趋势
              <ChevronRight />
            </button>
          </div>
          <div className="deviceScroll" key={selected}>
            <div className={'deviceHero ' + (!b ? 'compactHero' : '')}>
              <div className="heroText">
                <div className="deviceId">
                  {unit?.id ?? selected} <i>/</i>{' '}
                  {b
                    ? prov !== undefined
                      ? '换流枢纽'
                      : unit
                        ? unit.type + '机组'
                        : detail
                          ? b.kv + ' kV 母线'
                          : idPic === 'B9'
                            ? o.areas.length
                              ? '区域联络'
                              : '外部联络'
                            : b.kv + ' kV · ' + (nodeTitle[idPic] ?? '变电站')
                    : section
                      ? '监视断面'
                      : dc
                        ? '直流输电'
                        : e?.kind === 'transformer'
                          ? '变压器'
                          : e?.kind === 'coupler'
                            ? '母联开关'
                            : '交流线路'}
                </div>
                <h2>{title}</h2>
                <b
                  className={
                    'state ' +
                    (['运行中', '已合闸', '限额内'].includes(quality)
                      ? 'mint'
                      : /失电|故障|过载|退出|超限/.test(quality)
                        ? 'red'
                        : 'amber')
                  }
                >
                  <i />
                  {quality}
                </b>
              </div>
              {b && (
                <>
                  <div className="heroRing" />
                  <img src={pictures[idPic]} alt="" draggable="false" />
                </>
              )}
              {!b && <RadioTower className="heroIcon" strokeWidth={1} />}
            </div>
            {gid && !detail && <div className="note">{problem || '正在同步区域设备量测'}</div>}
            {detail && feed && (
              <button
                className="agcLink more upstream"
                onClick={() => select(feed.id === selected ? detail.zone : feed.id)}
              >
                <Waypoints />
                上级接入<span>{upstream}</span>
                <ChevronRight />
              </button>
            )}
            {detail && (
              <button className="agcLink more" onClick={() => net(detail.zone, detail.id, selected)}>
                <Waypoints />
                查看区域接线<span>{detail.id}</span>
                <ChevronRight />
              </button>
            )}
            {prov !== undefined && (
              <Province o={o} index={Number(prov)} select={select} showProvince={showProvince} />
            )}
            {asset && (
              <>
                <div className="readingRow">
                  <Metric label={dc ? '输送功率' : '实际出力'} value={num(asset.p)} unit="MW" accent="mint" />
                  <Metric label={dc ? '直流计划' : '目标出力'} value={num(asset.target)} unit="MW" />
                </div>
                <div className="miniGrid">
                  {unit ? (
                    <>
                      <span>
                        无功{' '}
                        <b>
                          {num(unit.q)} <small>Mvar</small>
                        </b>
                      </span>
                      <span>
                        电压{' '}
                        <b>
                          {num(b?.vm, 3)} <small>pu</small>
                        </b>
                      </span>
                    </>
                  ) : (
                    <>
                      <span>
                        额定 <b>±{dc!.kv} kV</b>
                      </span>
                      <span>
                        损耗率 <b>{num(dc!.loss * 100)}%</b>
                      </span>
                    </>
                  )}
                </div>
                {unit?.voltageControl && (
                  <div className="miniGrid regulatorValues">
                    <span>
                      电压目标 <b>{num(unit.voltageTarget ?? unit.vm, 3)} pu</b>
                    </span>
                    <span className={qLimit(unit) ? 'amber' : ''}>
                      {qLimit(unit) || '无功范围'}{' '}
                      <b>
                        {num(unit.qmin, 0)} 至 {num(unit.qmax, 0)} Mvar
                      </b>
                    </span>
                  </div>
                )}
                {dc && (
                  <div className="terminalNames hvdc">
                    {[dc.from, dc.to].map((k) => (
                      <button key={k} onClick={() => select('T' + k)}>
                        {o.areas[Number(k[1])].name}
                        <small>{k}</small>
                      </button>
                    ))}
                    <ArrowRight />
                  </div>
                )}
                {(unit || dc) && (
                  <button className="trendLink" onClick={go}>
                    <Activity />
                    {unit ? '出力趋势' : '直流输送与计划趋势'}
                    <ArrowUpRight />
                  </button>
                )}
                {unit && o.trends.length > 1 && (
                  <button className="tinyPlot" onClick={go}>
                    <Plot
                      height={42}
                      times={o.trends.map((t) => t.t)}
                      data={o.trends.map((t) => t.units[o.units.indexOf(unit)]?.[0] ?? null)}
                      ghost={o.trends.map((t) => t.units[o.units.indexOf(unit)]?.[1] ?? null)}
                      ticks
                    />
                  </button>
                )}
              </>
            )}
            {b && (
              <>
                {!unit && (
                  <>
                    <div className="readingRow">
                      <Metric label="母线电压" value={num(b.vm == null ? null : b.kv * b.vm)} unit="kV" />
                      <Metric label={detail ? '本母线负荷' : '区域负荷'} value={num(zone.demand)} unit="MW" />
                    </div>
                    <div className="miniGrid">
                      <span>
                        电压 <b>{num(b.vm, 3)} pu</b>
                      </span>
                      <span>
                        失供 <b>{num(zone.unknown || !o.summary.valid ? null : zone.unserved)} MW</b>
                      </span>
                    </div>
                    {!detail && (
                      <button className="trendLink" onClick={go}>
                        <Activity />
                        电压与负荷趋势
                        <ArrowUpRight />
                      </button>
                    )}
                  </>
                )}
                {zone.groups > 0 && (
                  <button className="agcLink more" onClick={() => net(bus)}>
                    <Waypoints />
                    区域接线<span>{zone.count.toLocaleString()} 母线</span>
                    <ChevronRight />
                  </button>
                )}
                <button
                  className="linksTitle"
                  aria-expanded={details || !unit}
                  onClick={() => toggle(!details)}
                >
                  关联设备 · {linked.length} <Ellipsis />
                </button>
                {(details || !unit) && <Links o={o} select={select} items={linked} />}
              </>
            )}
            {e && (
              <>
                <div className="terminalNames">
                  {[e.from, e.to].map((k) => (
                    <button key={k} onClick={() => select(k)}>
                      {nameOf(o, k).split(' · ').at(-1)} <small>{k}</small>
                    </button>
                  ))}
                  <ArrowRight />
                </div>
                {e.kind !== 'coupler' ? (
                  <>
                    <div className="readingRow">
                      <Metric label="首端有功" value={num(e.p)} unit="MW" />
                      <Metric label="负载率" value={num(e.loading)} unit="%" accent={toneFor(e.loading)} />
                    </div>
                    <div className="miniGrid">
                      <span>
                        无功 <b>{num(e.q)} Mvar</b>
                      </span>
                      <span>
                        容量 <b>{num(e.rate, 0)} MVA</b>
                      </span>
                    </div>
                    {!detail && (
                      <button className="trendLink" onClick={go}>
                        <ChartNoAxesCombined />
                        支路潮流趋势
                        <ArrowUpRight />
                      </button>
                    )}
                  </>
                ) : (
                  <p className="note">断开后分段运行。未验证的有源孤岛禁止直接并列。</p>
                )}
                {e.kind === 'transformer' && (
                  <div className="note">
                    <Info />
                    当前主变未建模分接头及调压控制，可查看相邻线路。
                  </div>
                )}
                {e.kind === 'line' && (
                  <div className="note">
                    <Info />
                    线路长 {num(e.km)} km · 两端分别操作。单端断开仍可能有充电无功。
                  </div>
                )}
              </>
            )}
            {known && o.areas.length > 0 && <TransferLinks o={o} select={select} selected={selected} />}
            {!known && !gid && (
              <>
                <button className="trendLink" onClick={go}>
                  <Activity />
                  断面潮流趋势
                  <ArrowUpRight />
                </button>
                {o.sections
                  .filter((sec) => sec.id === selected)
                  .map((sec) => (
                    <div key={sec.id} className="edit">
                      <div className="editLabel">
                        <strong>{sec.name}</strong>
                        {num(sec.flow)} / {sec.limit} MW
                      </div>
                      {sec.terms.map((a) => (
                        <button className="agcLink" key={a.edge} onClick={() => select(a.edge)}>
                          {a.sign > 0 ? <ArrowUpRight /> : <ArrowDownRight />}
                          {nameOf(o, a.edge)}
                          <span>{num(sectionPower(o, a.edge, a.sign), 0)} MW</span>
                          <ChevronRight />
                        </button>
                      ))}
                    </div>
                  ))}
                {o.areas.length > 0 && (
                  <>
                    <TransferLinks o={o} select={select} selected={selected} />
                  </>
                )}
              </>
            )}
          </div>
        </section>
        <EventStrip {...{ o, open, select, order, readOnly }} />
      </aside>
    </>
  )
}
