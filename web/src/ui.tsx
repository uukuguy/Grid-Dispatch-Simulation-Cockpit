import { LanguageSwitch } from './i18n/Links'
import { locale } from './i18n/locale'
import { useState, useLayoutEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react'
import {
  X,
  TriangleAlert,
  CheckCircle2,
  Info,
  Flame,
  Waves,
  Wind,
  Warehouse,
  Building2,
  Network,
  UtilityPole,
  Factory,
  PlugZap,
  ArrowDownToLine,
} from 'lucide-react'
import type { Live } from '../../engine/runtime'
import type { Intent } from '../../engine/commands'
import type { EdgeView } from '../../engine/instruments'
import solarTower from './art/Bcsp.webp'
import solarArray from './art/Bpv.webp'
import hydro from './art/B1.webp'
import coal from './art/B2.webp'
import north from './art/B3.webp'
import station from './art/B4.webp'
import wind from './art/B6.webp'
import city from './art/B7.webp'
import port from './art/B8.webp'
import inter from './art/B9.webp'

export function generatorPicture(type: string) {
  if (type === '光热') return 'Bcsp'
  if (type === '光伏') return 'Bpv'
  if (/风/.test(type)) return 'B6'
  if (/水|抽蓄/.test(type)) return 'B1'
  return 'B2'
}
export const pictures: Record<string, string> = {
  Bcsp: solarTower,
  Bpv: solarArray,
  B1: hydro,
  B2: coal,
  B3: north,
  B4: station,
  B5: station,
  B6: wind,
  B7: city,
  B8: port,
  B9: inter,
}
export const nodeIcon: Record<string, typeof Flame> = {
  B1: Waves,
  B2: Flame,
  B3: UtilityPole,
  B4: Network,
  B5: Network,
  B6: Wind,
  B7: Building2,
  B8: Warehouse,
  B9: PlugZap,
}
export const genMap: Record<string, string> = { B1: 'G1', B2: 'G2', B6: 'G3' }
export const busMap: Record<string, string> = { G1: 'B1', G2: 'B2', G3: 'B6' }
export const nodeTitle: Record<string, string> = {
  B1: '水力发电',
  B2: '火力发电',
  B3: '变电站',
  B4: '枢纽站',
  B5: '枢纽站',
  B6: '风力发电',
  B7: '城市负荷',
  B8: '工业负荷',
  B9: '外部联络',
}
export const splitId = (id: string) => id.replace(/^A\d-/, '')
export const prefix = (id: string) => id.match(/^A\d-/)?.[0] ?? ''
export function nameOf(o: Live, id: string) {
  const item = [...o.units, ...o.network.edges, ...o.network.buses, ...o.dc, ...o.sections].find(
    (a) => a.id === id
  )
  return item?.name ?? (id === 'AGC' ? '简化 AGC' : id)
}
export function intentText(o: Live, i: Intent) {
  const key = i.target.split(':')[0]
  if (i.kind === 'ack') return o.alarms.find((a) => a.id === i.target)?.text ?? '确认'
  if (i.kind === 'switch')
    return (
      nameOf(o, key) +
      (i.target.endsWith(':T') ? ' · 末端' : i.target.endsWith(':F') ? ' · 首端' : '') +
      (i.closed ? '合闸' : '分闸')
    )
  if (i.kind === 'agc') return i.enabled ? '投入简化 AGC · ' + num(i.mw) + ' MW' : '退出简化 AGC'
  if (i.kind === 'voltage') return nameOf(o, key) + ' · 机端电压目标 ' + num(i.pu, 3) + ' pu'
  return nameOf(o, key) + ' → ' + num(i.mw) + ' MW'
}
export const num = (v: number | null | undefined, digits = 1) =>
  v == null || !Number.isFinite(v)
    ? '—'
    : v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
export const time = (t: number) =>
  [Math.floor(t / 60), Math.floor(t % 60)].map((n) => String(n).padStart(2, '0')).join(':')
export const clock = (o: Pick<Live, 'stamp' | 't'>, t = o.t) =>
  new Date(Date.parse(o.stamp) + 8 * 3600000 + t * 1000).toISOString().slice(11, 19)
export const lineStatus = (e: EdgeView) =>
  e.unavailable
    ? '故障退出'
    : !e.positions.every(Boolean)
      ? e.positions.some(Boolean)
        ? '单端断开'
        : '已分闸'
      : e.kind === 'coupler'
        ? '已合闸'
        : e.loading === null
          ? '未知'
          : e.loading > 100
            ? '过载'
            : '运行中'
export const toneFor = (n: number | null, trigger = 100) =>
  n == null ? 'muted' : n > trigger ? 'red' : n > trigger * 0.8 ? 'amber' : 'mint'
export function Brand() {
  return (
    <div className="brand">
      <svg width="43" height="42" viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <path
          fill="#64F8DB"
          d="M3 24 15 4h15l-9 12h-4L9 29zM13 35l5-8h9l-5 8zM10 31l8-12h12L41 6l-7 15-5 4H17z"
        />
        <path fill="#1EDAC8" d="m45 23-12 21H18l8-11h4l9-15zM20 15 30 4h9L28 15zM9 34l5 4h4l-4 6H3z" />
      </svg>
      <div>
        <b>潮境</b>
        <small>{locale() === 'en' ? 'DISPATCH' : 'TIDAL GRID'}</small>
        <span className="trialMark">试玩版</span>
      </div>
    </div>
  )
}
export function IconButton({
  title,
  onClick,
  children,
  active = false,
  disabled = false,
  extra = '',
}: {
  title: string
  onClick: () => void
  children: ReactNode
  active?: boolean
  disabled?: boolean
  extra?: string
}) {
  return (
    <button
      className={'iconBtn ' + (active ? 'active ' : '') + extra}
      aria-label={title}
      title={title}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  )
}
export function Modal({
  title,
  kicker,
  tools,
  close,
  children,
  wide = false,
  cls = '',
}: {
  title: string
  kicker?: string
  tools?: ReactNode
  close: () => void
  children: ReactNode
  wide?: boolean
  cls?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  // Replace top-layer dialogs in the same commit, before the browser can paint
  // the underlying map. Native close() already restores focus in most browsers.
  useLayoutEffect(() => {
    const el = ref.current!,
      prior = document.activeElement as HTMLElement | null
    el.showModal()
    return () => {
      el.close()
      if (prior?.isConnected && document.activeElement !== prior) prior.focus?.({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={'modal ' + (wide ? 'wide ' : '') + cls}
      onCancel={(ev) => {
        ev.preventDefault()
        // Cancel bubbles through React portals, even though native cancel
        // events only target the top dialog. Escape should dismiss one layer.
        ev.stopPropagation()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modalBody">
        <div className="modalHead">
          <div>
            {kicker && <small className="eyebrow">{kicker}</small>}
            <h2>{title}</h2>
          </div>
          {tools}
          <LanguageSwitch />
          <IconButton title="关闭" onClick={close}>
            <X />
          </IconButton>
        </div>
        {children}
      </div>
    </dialog>
  )
}
type Point = number | null
export function Plot({
  data,
  times,
  color = 'var(--mint)',
  ghost,
  height = 64,
  ticks = false,
  labels,
  empty = '等待采样',
  min,
  max,
}: {
  data: Point[]
  times?: number[]
  ghost?: Point[]
  height?: number
  color?: string
  ticks?: boolean
  labels?: [string, string]
  empty?: string
  min?: number
  max?: number
}) {
  const id = 'p' + useId().replace(/[^\w]/g, '')
  const values = [...data, ...(ghost ?? [])].filter((x): x is number => x !== null && Number.isFinite(x))
  const low = min ?? Math.min(...values),
    high = max ?? Math.max(...values)
  const range = Math.max(1e-6, high - low)
  const [cursor, setCursor] = useState<number | null>(null)
  const seconds = times && times.length === data.length ? times.at(-1)! - times[0] : 0
  const x = (i: number) =>
    seconds
      ? 3 + ((times![i] - times![0]) * 293) / seconds
      : data.length > 1
        ? 3 + (i / (data.length - 1)) * 293
        : 3
  function pick(clientX: number, rect: DOMRect) {
    if (!labels || !times) return
    const u = (300 * (clientX - rect.left)) / rect.width
    let pos = 0
    for (let i = 1; i < times.length; i++) if (Math.abs(x(i) - u) <= Math.abs(x(pos) - u)) pos = i
    setCursor(pos)
  }
  const index = cursor === null ? null : Math.min(cursor, data.length - 1)
  const y = (v: number) => (high === low ? height / 2 : height - 7 - ((height - 14) * (v - low)) / range)
  const lines = (a: Point[]) => {
    const groups: string[][] = []
    for (let i = 0; i < a.length; i++) {
      const v = a[i]
      if (v === null) continue
      if (i === 0 || a[i - 1] === null) groups.push([])
      groups.at(-1)!.push(x(i) + ',' + y(v))
    }
    return groups
  }
  const last = data.at(-1)
  return (
    <div className="plot" style={{ '--chart': color } as CSSProperties}>
      <svg
        viewBox={'0 0 300 ' + height}
        preserveAspectRatio="none"
        width="100%"
        height={height}
        aria-hidden
        onPointerMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerLeave={() => setCursor(null)}
      >
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor={color} stopOpacity=".27" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks &&
          [7, height * 0.5, height - 7].map((a) => (
            <line key={a} stroke="#8297ad40" strokeDasharray="3 5" y1={a} y2={a} x1="0" x2="300" />
          ))}
        {lines(data).map((p, i) => (
          <g key={i}>
            {p.length > 1 && (
              <polygon
                fill={'url(#' + id + ')'}
                points={[
                  p[0].split(',')[0] + ',' + height,
                  ...p,
                  p.at(-1)!.split(',')[0] + ',' + height,
                ].join(' ')}
              />
            )}
            <polyline
              points={p.join(' ')}
              stroke={color}
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
              fill="none"
              strokeLinejoin="round"
            />
          </g>
        ))}
        {ghost &&
          lines(ghost).map((p, i) => (
            <polyline
              key={i}
              points={p.join(' ')}
              stroke="var(--amber)"
              strokeWidth="1.4"
              vectorEffect="non-scaling-stroke"
              strokeDasharray="4 4"
              fill="none"
            />
          ))}
        {last != null && <circle cx={x(data.length - 1)} cy={y(last)} fill={color} r="3" />}
        {index != null && (
          <line x1={x(index)} x2={x(index)} y1="0" y2={height} stroke="currentColor" strokeDasharray="3 3" />
        )}
      </svg>
      {index != null && times && (
        <span className="chartCrosshair" style={{ left: Math.max(16, Math.min(84, x(index) / 3)) + '%' }}>
          {time(times[index])} · {num(data[index], 3)}
          {ghost ? ' / ' + num(ghost[index], 2) : ''}
        </span>
      )}
      {data.length < 2 && <span className="plotEmpty">{empty}</span>}
      {labels && (
        <div className="ends">
          <small>{labels[0]}</small>
          <small>{labels[1]}</small>
        </div>
      )}
    </div>
  )
}
export function Metric({
  label,
  value,
  unit,
  accent = '',
}: {
  label: string
  value: string | number
  unit?: string
  accent?: string
}) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong className={accent}>
        {value} {unit && <small>{unit}</small>}
      </strong>
    </div>
  )
}
export function priorityAlarms(o: Live) {
  const fault = (id: string) => Number(/^(trip|derate):/.test(id))
  return [...o.alarms].sort(
    (a, b) =>
      Number(a.acked !== null) - Number(b.acked !== null) ||
      Number(b.level === 'critical') - Number(a.level === 'critical') ||
      fault(b.id) - fault(a.id) ||
      a.since - b.since
  )
}
export const alertIcon = { info: Info, warning: TriangleAlert, critical: TriangleAlert, ok: CheckCircle2 }
export const fallbackIcon = Factory
export const loadIcon = ArrowDownToLine
export type View = 'scene' | 'wiring' | 'national' | 'all'
export type Panel =
  | 'waves'
  | 'dispatch'
  | 'library'
  | 'emergency'
  | 'quick'
  | 'archive'
  | 'guide'
  | 'search'
  | 'net'
  | 'chart'
  | 'finish'
  | 'confirm'
  | 'teacher'
  | 'identity'
  | 'report'
  | 'limits'
  | 'actions'
  | 'settings'
  | 'ledger'
  | 'agc'
  | 'reset'
  | 'territory'
  | 'provinces'
  | 'layers'
  | null
