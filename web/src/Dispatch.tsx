import { matches } from './i18n/english'
import { useState } from 'react'
import {
  Activity,
  Bell,
  Bolt,
  CalendarClock,
  Check,
  ChevronRight,
  CircleDot,
  Gauge,
  LockKeyhole,
  MapPin,
  Search,
  SlidersHorizontal,
  TowerControl,
  Unplug,
  Zap,
} from 'lucide-react'
import { canDispatch } from '../../engine/authority'
import type { DialogProps } from './Dialogs'
import { Range, SwitchButtons, UnitMode, VoltageEditor } from './Inspector'
import { Modal, num, intentText, lineStatus, time } from './ui'
import './dispatch.css'

type Tab = 'generator' | 'line' | 'coupler' | 'dc' | 'agc' | 'alert' | 'orders'
const names: Record<Tab, string> = {
  generator: '机组调节',
  line: '线路开关',
  coupler: '母联分合',
  dc: '直流计划',
  agc: '自动调节',
  alert: '告警确认',
  orders: '指令回执',
}
const icons = {
  generator: Gauge,
  line: Unplug,
  coupler: CircleDot,
  dc: Zap,
  agc: SlidersHorizontal,
  alert: Bell,
  orders: CalendarClock,
}
type Item = { id: string; name: string; title: string; value: string; restriction: string; reason?: string }
export function Dispatch(p: DialogProps) {
  const { o, order, open, select, readOnly, selected } = p
  const permitted = (id: string) => canDispatch(o.authority, id)
  const [tab, change] = useState<Tab>(() => {
      if (permitted(selected)) {
        if (o.dc.some((d) => d.id === selected)) return 'dc'
        const edge = o.network.edges.find((e) => e.id === selected)
        if (edge && edge.kind !== 'transformer') return edge.kind
      }
      if (o.units.some((g) => permitted(g.id))) return 'generator'
      return o.dc.some((d) => permitted(d.id)) ? 'dc' : 'line'
    }),
    [focus, pick] = useState(selected),
    [term, query] = useState('')
  const [regulating, setRegulating] = useState('')
  const [draft, setDraft] = useState<{ id: string; value: number; previous: number }>()
  const inFlight = (id: string) => o.pending.some((a) => a.command.intent.target.split(':')[0] === id)
  const choices: Record<Tab, Item[]> = {
    generator: [],
    dc: [],
    line: [],
    coupler: [],
    agc: [],
    alert: [],
    orders: [],
  }
  for (const u of [...o.units, ...o.dc]) {
    if (!permitted(u.id)) continue
    const dc = 'limit' in u
    choices[dc ? 'dc' : 'generator'].push({
      id: u.id,
      name: u.name,
      title: dc ? '跨区直流' : u.type,
      value: num(u.p) + ' MW',
      restriction: !u.online
        ? '设备退出'
        : u.lock ||
          (!dc && !u.connected
            ? '孤岛待核'
            : inFlight(u.id)
              ? '指令待执行'
              : !dc && o.agc.enabled && o.agc.weights[u.id] > 0
                ? '由 AGC 调节'
                : ''),
    })
  }
  for (const e of o.network.edges) {
    if (e.kind === 'transformer' || !permitted(e.id)) continue
    const line = e.kind === 'line'
    choices[e.kind].push({
      id: e.id,
      name: e.name,
      title: line
        ? '首端 ' + (e.positions[0] ? '合' : '分') + ' · 末端 ' + (e.positions[1] ? '合' : '分')
        : '母联开关',
      value: line && e.positions.every(Boolean) && !e.unavailable ? num(e.loading) + '%' : lineStatus(e),
      restriction: e.unavailable
        ? '故障闭锁'
        : (line ? e.locks.some(Boolean) : e.locks[0])
          ? '操作受限'
          : inFlight(e.id)
            ? '待执行'
            : '',
    })
  }
  if (choices.generator.length)
    choices.agc.push({
      id: 'AGC',
      name: '简化 AGC',
      title: '总目标与参与系数',
      value: o.agc.enabled ? '已投入' : '未投入',
      restriction: inFlight('AGC') ? '指令待执行' : '',
    })
  choices.alert = o.alarms
    .filter((a) => a.acked === null)
    .map((a) => ({ id: a.id, name: a.text, title: a.target, value: time(a.since), restriction: '' }))
  const items = choices[tab]
  const rows = items.filter((a) => matches(term, a.name, a.id, a.title))
  const choice = rows.find((r) => r.id === focus) ?? rows[0]
  const gen = o.units.find((u) => u.id === choice?.id),
    dc = o.dc.find((d) => d.id === choice?.id)
  const unit = gen ?? dc,
    line = o.network.edges.find((e) => e.id === choice?.id)
  const value = unit
    ? draft?.id === unit.id && draft.previous === unit.target
      ? draft.value
      : unit.target
    : 0
  const alarm = o.alarms.find((a) => a.id === choice?.id)
  const move = (id: string) => {
    open(null)
    select(id)
  }
  const total =
    choices.generator.length +
    choices.line.length * 2 +
    choices.coupler.length +
    choices.dc.length +
    choices.agc.length
  const disabled = readOnly || !!choice?.restriction
  const scope = o.authority?.desks.map((d) =>
    d === 'N' ? '总调度席' : o.areas.find((a) => a.id === d)?.name + '区域调度席'
  )
  return (
    <Modal title="调度指令" wide cls="dispatch" kicker="DISPATCH ORDERS" close={() => open(null)}>
      <div className="between dispatchIntro">
        <strong>
          <TowerControl /> {o.authority?.joint ? scope?.join(' · ') : (o.authority?.label ?? o.profile.name)}
        </strong>
        <small>
          {total} 个骨干控制点 · {o.pending.length} 条待执行
        </small>
      </div>
      <div className="orderTabs">
        {(Object.keys(choices) as Tab[]).map((k) => {
          const Icon = icons[k]
          return (
            <button
              key={k}
              data-order={k}
              aria-pressed={tab === k}
              onClick={() => {
                change(k)
                query('')
                pick(selected)
              }}
            >
              <Icon />
              {names[k]}
              <b>{k === 'orders' ? o.receipts.length : choices[k].length}</b>
            </button>
          )
        })}
      </div>
      {tab === 'orders' ? (
        <div className="receiptList">
          {!o.receipts.length && <p>暂无指令。待执行、已生效、执行失败和拒绝回执会在此显示。</p>}
          {o.receipts.map((r) => (
            <button key={r.eventId} onClick={() => move(r.command.intent.target.split(':')[0])}>
              <small>
                v{r.version} · {time(r.effective ?? r.at)}
              </small>
              <strong>{intentText(o, r.command.intent)}</strong>
              <span className={r.status === 'executed' ? 'mint' : r.status === 'pending' ? 'amber' : 'red'}>
                {r.message}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="dispatchSplit">
          <div>
            <label className="orderFind">
              <Search />
              <input value={term} placeholder="搜索本类设备或编号" onChange={(e) => query(e.target.value)} />
            </label>
            <div className="orderList">
              {rows.map((a) => (
                <button key={a.id} onClick={() => pick(a.id)} aria-pressed={a === choice}>
                  <div>
                    <b>{a.name}</b>
                    <small>
                      {a.id} · {a.title}
                    </small>
                  </div>
                  <span className={a.restriction ? 'amber' : ''}>{a.restriction || a.value}</span>
                  <ChevronRight />
                </button>
              ))}
              {!rows.length && (
                <p>
                  {term
                    ? '未找到匹配设备'
                    : tab === 'dc' && !o.areas.length
                      ? '当前区域专项未建模直流。进入总调度席协同任务可以调节直流计划。'
                      : tab === 'alert'
                        ? '当前没有待确认告警。'
                        : '本席没有这类可控设备。'}
                </p>
              )}
            </div>
          </div>
          <div className="orderAction">
            {choice ? (
              <>
                <div className="between">
                  <small>
                    {choice.id} · {choice.title}
                  </small>
                  {tab !== 'agc' && (
                    <button onClick={() => move(alarm?.target ?? choice.id)}>
                      <MapPin size={14} />
                      图上定位
                    </button>
                  )}
                </div>
                <div className="dispatchDevice">
                  <h3>{choice.name}</h3>
                  {gen?.voltageControl && (
                    <UnitMode
                      active={regulating === gen.id}
                      toggle={(on) => setRegulating(on ? gen.id : '')}
                    />
                  )}
                </div>
                {gen?.voltageControl && regulating === gen.id ? (
                  <VoltageEditor
                    key={gen.id}
                    o={o}
                    unit={gen}
                    readOnly={readOnly}
                    order={order}
                    drafting={p.drafting}
                  />
                ) : (
                  unit && (
                    <>
                      <div className="miniGrid">
                        <span>
                          实际功率 <b>{num(unit.p)} MW</b>
                        </span>
                        <span>
                          当前目标 <b>{num(unit.target)} MW</b>
                        </span>
                        <span>
                          调节速率 <b>{num(unit.ramp)} MW/s</b>
                        </span>
                        <span>
                          响应延迟 <b>{unit.delay} s</b>
                        </span>
                      </div>
                      <div className="edit">
                        <div className="editLabel">
                          <strong>{dc ? '直流计划' : '有功目标'}</strong>
                          <span>MW</span>
                        </div>
                        <Range
                          value={value}
                          min={gen?.min ?? 0}
                          max={unit.cap}
                          disabled={disabled}
                          set={(v) => setDraft({ id: unit.id, value: v, previous: unit.target })}
                        />
                      </div>
                      {choice.restriction && (
                        <div className="note amber">
                          <LockKeyhole />
                          {choice.restriction}
                        </div>
                      )}
                      <button
                        className="primary"
                        disabled={disabled || Math.abs(value - unit.target) < 0.001}
                        onClick={() => order({ kind: dc ? 'dc' : 'generator', target: unit.id, mw: value })}
                      >
                        <Zap />
                        {p.drafting ? '编入方案' : '下达指令'} · {num(value)} MW
                      </button>
                    </>
                  )
                )}
                {line && (
                  <>
                    <div className="miniGrid">
                      <span>
                        首端 <b>{line.from}</b>
                      </span>
                      <span>
                        末端 <b>{line.to}</b>
                      </span>
                    </div>
                    {line.kind === 'line' && (
                      <p>
                        首端潮流 {num(line.p)} MW · 负载率 {num(line.loading)}%
                      </p>
                    )}
                    <SwitchButtons edge={line} o={o} order={order} readOnly={readOnly} />
                    <p>每步分别校验状态并记录操作票。分合闸后请核对回执和新潮流。</p>
                  </>
                )}
                {tab === 'agc' && (
                  <>
                    <p>选择参与机组，调整总功率目标和各机组参与系数。已参与的机组由控制器分配有功。</p>
                    <div className="miniGrid">
                      <span>
                        运行状态 <b>{choice.value}</b>
                      </span>
                      <span>
                        总目标 <b>{num(o.agc.mw)} MW</b>
                      </span>
                    </div>
                    <button className="primary" onClick={() => open('agc')}>
                      <SlidersHorizontal />
                      配置 AGC
                    </button>
                  </>
                )}
                {alarm && (
                  <>
                    <p>确认仅记录响应时间，设备状态由仿真计算决定。</p>
                    <button
                      className="primary"
                      disabled={readOnly}
                      onClick={() => order({ kind: 'ack', target: alarm.id })}
                    >
                      <Check />
                      确认告警
                    </button>
                  </>
                )}
              </>
            ) : (
              <div className="orderEmpty">
                <Bolt />
                <p>可切换其他指令类型，或在全网图中选择具体设备。</p>
              </div>
            )}
          </div>
        </div>
      )}
      <div className="modalFoot">
        <small>
          {p.drafting ? '拟令模式 · 加入当前方案，复核后逐条签发' : '合成教学指令 · 仅作用于本次仿真'}
        </small>
        <button className="secondary" onClick={() => open('search')}>
          <Search />
          查找下级设备
        </button>
        <button className="secondary" onClick={() => open('actions')}>
          <Activity />
          操作记录
        </button>
      </div>
    </Modal>
  )
}
