import { useState, useEffect, type CSSProperties } from 'react'
import {
  Activity,
  ArrowRight,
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
} from './ui'

type Props = {
  o: Live
  selected: string
  select: (id: string) => void
  open: (p: Panel) => void
  order: (i: Intent) => void
  readOnly: boolean
  net: (id: string) => void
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
  const adjust = (n: number) => set(Math.min(max, Math.max(min, Math.round(n * 100) / 100)))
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
            value={value}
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
          {num(min, 0)} {unit}
        </span>
        <span>
          {num(max, 0)} {unit}
        </span>
      </div>
    </div>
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
        const locked = e.locks[i] || (!closed && e.unavailable ? '故障闭锁' : '')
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
export function Inspector({ o, selected, select, open, order, readOnly, net }: Props) {
  const key = splitId(selected),
    bus = prefix(selected) + (busMap[key] ?? key)
  const unit = o.units.find((u) => u.id === selected || u.bus === selected)
  const b = o.network.buses.find((x) => x.id === bus)
  const e = o.network.edges.find((x) => x.id === selected)
  const dc = o.dc.find((d) => d.id === selected)
  const known = b || e || dc
  const asset = unit || dc
  const isAgc = unit && o.agc.enabled && o.agc.weights[unit.id] > 0
  const [value, set] = useState(asset?.target ?? 0)
  const [details, toggle] = useState(false)
  useEffect(() => {
    set(asset?.target ?? 0)
  }, [selected, asset?.target])
  const zone = o.zones[bus]
  const pending = o.pending.find(
    (a) => a.command.intent.target.split(':')[0] === selected || a.command.intent.target === unit?.id
  )
  const lock =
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
  const quality =
    o.measuredAt !== o.t
      ? '延迟 ' + (o.t - o.measuredAt) + ' s'
      : b?.missing
        ? '缺测'
        : !o.summary.valid
          ? '未知'
          : !b && e?.unavailable
            ? '故障退出'
            : b?.supply === 0
              ? '失电'
              : b?.supply === 2
                ? '孤岛未验证'
                : asset && !asset.online
                  ? '已退出'
                  : e
                    ? lineStatus(e)
                    : '运行中'
  const title = (known?.name ?? '省间断面').split(' · ').at(-1)
  const linked = o.network.edges.filter((l) => l.from === bus || l.to === bus)
  const go = () => open('chart')
  const assoc = o.alarms.find((a) => a.acked === null && (a.target === selected || a.target === bus))
  const idPic = splitId(bus) === 'B5' ? 'B4' : splitId(bus)
  const activeKey = asset?.id ?? selected
  const latest = o.receipts.find((a) => a.command.intent.target.split(':')[0] === activeKey)
  const min = unit?.min ?? 0
  const disabled = readOnly || !!lock
  return (
    <aside className="side">
      <section className="mission">
        <div className="missionTitle">
          <span>
            <Crosshair size={16} />
            演练任务
          </span>
          <button onClick={() => open('library')} title="切换演练">
            切换演练
            <ChevronRight />
          </button>
        </div>
        <div className="missionMain">
          <h2>{o.course.title}</h2>
          <div className={'difficulty l' + o.course.level} title={'难度 ' + o.course.level + ' / 5'}>
            {[1, 2, 3, 4, 5].map((i) => (
              <i className={i <= o.course.level ? 'lit' : ''} key={i} />
            ))}
          </div>
        </div>
        <p>{o.course.goal}</p>
        <div className="missionTrack">
          <div style={{ width: (100 * o.t) / o.duration + '%' }} />
        </div>
        <div className="missionFoot">
          <span>
            <Clock3 />
            {time(o.t)} <i>/</i> {time(o.duration)}
          </span>
          <button onClick={() => open('guide')}>
            <Info /> {o.hint ? '任务简报' : '考核说明'}
          </button>
        </div>
      </section>
      <section className="device">
        <div className="deviceCap">
          <span>
            <Settings2 /> 设备控制
          </span>
          <button onClick={() => open('actions')} title="操作记录">
            <Hourglass />
            {o.pending.length ? '待执行 ' + o.pending.length : '操作记录'} <ChevronRight />
          </button>
        </div>
        <div className="deviceScroll" key={selected}>
          <div className={'deviceHero ' + (!b ? 'compactHero' : '')}>
            <div className="heroText">
              <div className="deviceId">
                {unit?.id ?? selected} <i>/</i>{' '}
                {b
                  ? nodeTitle[idPic]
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
                  (['运行中', '已合闸'].includes(quality)
                    ? 'mint'
                    : /失电|故障|过载|退出/.test(quality)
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
          {assoc && (
            <button
              className="attention"
              disabled={readOnly}
              onClick={() => order({ kind: 'ack', target: assoc.id })}
            >
              <TriangleAlert />
              {assoc.text}
              <strong>确认</strong>
            </button>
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
              {unit && (
                <button className="trendLink" onClick={go}>
                  <Activity />
                  出力趋势
                  <ArrowUpRight />
                </button>
              )}
              {unit && o.trends.length > 1 && (
                <button className="tinyPlot" onClick={go}>
                  <Plot
                    height={42}
                    data={o.trends.map((t) => t.units[o.units.indexOf(unit)]?.[0] ?? null)}
                    ghost={o.trends.map((t) => t.units[o.units.indexOf(unit)]?.[1] ?? null)}
                    ticks
                  />
                </button>
              )}
              <div className="edit">
                <div className="editLabel">
                  <strong>{dc ? '调整直流计划' : '有功调节'}</strong>
                  <span>
                    {num(asset.ramp, 1)} MW/s · 延时 {asset.delay}s
                  </span>
                </div>
                <Range value={value} min={min} max={asset.cap} set={set} disabled={disabled} />
                <button
                  className="primary send"
                  disabled={disabled || value === asset.target || value < min || value > asset.cap}
                  onClick={() => order({ kind: unit ? 'generator' : 'dc', target: activeKey, mw: value })}
                >
                  {lock ? (
                    <>
                      <LockKeyhole />
                      {lock}
                    </>
                  ) : (
                    <>
                      <Zap fill="currentColor" />
                      下达指令{value !== asset.target ? ' · ' + num(value, 0) + ' MW' : ''}
                    </>
                  )}
                </button>
              </div>
              {unit && (
                <button className="agcLink" onClick={() => open('agc')}>
                  <SlidersHorizontal />
                  简化 AGC
                  <span className={o.agc.enabled ? 'mint' : ''}>{o.agc.enabled ? '已投入' : '未投入'}</span>
                  <ChevronRight />
                </button>
              )}
            </>
          )}
          {pending ? (
            <div className="note amber">
              <Clock3 />
              已受理 · {time(pending.due!)} 生效
            </div>
          ) : (
            latest && (
              <div className={'note ' + (latest.status === 'executed' ? 'mint' : 'amber')}>
                <CircleCheck />
                {latest.message}
              </div>
            )
          )}
          {b && (
            <>
              {!unit && (
                <>
                  <div className="readingRow">
                    <Metric label="母线电压" value={num(b.vm == null ? null : b.kv * b.vm)} unit="kV" />
                    <Metric label="区域负荷" value={num(zone.demand)} unit="MW" />
                  </div>
                  <div className="miniGrid">
                    <span>
                      电压 <b>{num(b.vm, 3)} pu</b>
                    </span>
                    <span>
                      失供 <b>{num(zone.unserved)} MW</b>
                    </span>
                  </div>
                  <button className="trendLink" onClick={go}>
                    <Activity />
                    电压与负荷趋势
                    <ArrowUpRight />
                  </button>
                </>
              )}
              {bus.endsWith('B4') && (
                <div className="edit">
                  <SwitchButtons
                    edge={o.network.edges.find((x) => x.id === prefix(bus) + 'C45')!}
                    order={order}
                    readOnly={readOnly}
                    o={o}
                  />
                </div>
              )}
              <button className="agcLink more" onClick={() => net(bus)}>
                <Waypoints />
                区域接线<span>{zone.count.toLocaleString()} 母线</span>
                <ChevronRight />
              </button>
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
                  <button className="trendLink" onClick={go}>
                    <ChartNoAxesCombined />
                    支路潮流趋势
                    <ArrowUpRight />
                  </button>
                </>
              ) : (
                <p className="note">断开后分段运行。未验证的有源孤岛禁止直接并列。</p>
              )}
              <div className="edit">
                <SwitchButtons edge={e} o={o} readOnly={readOnly} order={order} />
              </div>
              {e.kind === 'line' && (
                <div className="note">
                  <Info />
                  线路长 {num(e.km)} km · 两端分别操作。单端断开仍可能有充电无功。
                </div>
              )}
            </>
          )}
          {!known && (
            <>
              <p className="note">监视跨区输电与外部交换，限额来自教学模型。</p>
              {o.sections.map((sec) => (
                <div key={sec.id} className="edit">
                  <div className="editLabel">
                    <strong>{sec.name}</strong>
                    {num(sec.flow)} / {sec.limit} MW
                  </div>
                  {sec.terms.map((a) => (
                    <button className="agcLink" key={a.edge} onClick={() => select(a.edge)}>
                      {a.sign > 0 ? <ArrowUpRight /> : <ArrowDownRight />}
                      {nameOf(o, a.edge)}
                      <ChevronRight />
                    </button>
                  ))}
                </div>
              ))}
            </>
          )}
        </div>
      </section>
    </aside>
  )
}
