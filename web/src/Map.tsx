import { useLocale } from './i18n/locale'
import {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useMemo,
  type CSSProperties,
  type PointerEvent,
} from 'react'
import {
  Search,
  ZoomIn,
  ZoomOut,
  Scan,
  Sun,
  Layers3,
  Map as MapIcon,
  Workflow,
  Earth,
  ArrowUpRight,
  Unplug,
  RadioTower,
  CloudSun,
  CircleHelp,
  Snowflake,
  Wind,
  ChevronDown,
  ChevronsRight,
  TriangleAlert,
} from 'lucide-react'
import layout from '../../data/layout.json'
import districts from '../../data/region-layouts.json'
import { placeLabels, type LabelPath } from './labelLayout'
import { FullNetwork } from './FullNetwork'
import { Modes } from './MapModes'
import type { Lens } from './progress'
import { hosted } from './client'
import { sceneCard } from './sceneCards'
import harbor from './art/harbor.webp'
import atlas from './art/atlas.webp'
import harborMotion from './scene.json'
import { localName, places } from './Territory'
import type { Live } from '../../engine/runtime'
import type { EdgeView } from '../../engine/instruments'
import {
  IconButton,
  nodeIcon,
  genMap,
  busMap,
  num,
  lineStatus,
  priorityAlarms,
  splitId,
  prefix,
  type View,
  type Panel,
} from './ui'

type XY = [number, number]
type Path = {
  a: XY
  b: XY
  c: XY
  d: string
  color: string
  id: string
  e?: EdgeView
  loading: number | null
  flow: number | null
  open: boolean
  selected: boolean
  hvdc?: boolean
}
const offsets: Record<string, XY> = {
  L13: [0, -52],
  L12: [-33, 0],
  L36: [0, -46],
  L34: [-67, 4],
  L24: [0, -49],
  L65: [0, -21],
  L29: [-2, 15],
  L98: [0, 51],
  L48: [-54, 14],
  L58: [51, -12],
  T57: [5, -33],
  D10: [5, 166],
  D23: [0, -204],
  X05: [85, 47],
  X45: [-61, 0],
  X51: [-50, 36],
  X16: [-43, 6],
  X30: [47, 21],
}
const loc = layout as Record<string, number[]>
const tint = { mint: '#51f6cd', cyan: '#54daff', amber: '#ffbd56', red: '#ff6357', off: '#98a9b8' }
const at = ({ a, b, c }: Path, t: number): XY => [
  (1 - t) ** 2 * a[0] + 2 * t * (1 - t) * c[0] + t * t * b[0],
  (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * c[1] + t * t * b[1],
]
const tagAt = (id: string) =>
  (
    ({
      L12: 0.56,
      L48: 0.63,
      L29: 0.69,
      L65: 0.61,
      L34: 0.56,
      D10: 0.58,
      D23: 0.53,
      X45: 0.48,
      X05: 0.4,
      X14: 0.499,
    }) as Record<string, number>
  )[splitId(id)] ?? 0.5
const priority = (path: Path) =>
  path.hvdc || path.selected || path.open || path.loading == null || path.loading >= 80
// A focus view changes only the drawn corridors. It never opens switches or
// narrows the state estimator, the alarm list or the searchable equipment.
function focusedLines(o: Live, selected: string, paths: Path[]) {
  const hubs = new Set(o.authority?.desks.filter((d) => /^A\d+$/.test(d)).map((d) => 'U' + d.slice(1)))
  const hub = selected.match(/^T?(U\d+)$/)
  if (hub) hubs.add(hub[1])
  const watch = new Set([selected, o.mission?.detail?.focus, ...o.alarms.map((a) => a.target)])
  for (const s of o.sections) {
    if (watch.has(s.id) || s.flow == null || Math.abs(s.flow) > s.limit) {
      for (const term of s.terms) watch.add(term.edge)
    }
  }
  return paths.filter(
    (p) => priority(p) || watch.has(p.id) || (p.e && (hubs.has(p.e.from) || hubs.has(p.e.to)))
  )
}
const lineWidth = (e: Path) => (e.selected ? 4.6 : e.open ? 1.9 : 3.1)
const colors: Record<string, string> = {
  B1: '#4ae4ff',
  B2: '#ffb860',
  B6: '#74e9ff',
  B7: '#9fbeff',
  B8: '#c2b0ff',
}
export type MapProps = {
  lens?: Lens
  remember?: (lens: Lens) => void
  redispatch?: {
    ids: string[]
    pair?: { from: string; to: string }
    couple: (from: string, to: string) => void
  }
  projection?: { result: import('../../engine/planning').Study; label: string }
  hideProjection?: () => void
  o: Live
  view: View
  setView: (v: View) => void
  area: string
  setArea: (a: string) => void
  showProvince: (index: number) => void
  selected: string
  select: (id: string, focus?: boolean) => void
  setFilter: (value: MapProps['filter']) => void
  open: (p: Panel) => void
  motionOn: boolean
  filter: { region: string; kv: string; flows: boolean; labels: boolean }
  reset: number
}
function paths(o: Live, view: View, area: string, selected: string, points: Record<string, XY>) {
  const list: Path[] = []
  const add = (
    id: string,
    from: string,
    to: string,
    p: number | null,
    loading: number | null,
    open: boolean,
    e?: EdgeView
  ) => {
    const key = splitId(id)
    const a = points[splitId(from)],
      b = points[splitId(to)]
    if (!a || !b) return
    const [dx, dy] = offsets[key] ?? [0, 0]
    const c: XY = [
      (a[0] + b[0]) / 2 + (view === 'wiring' ? dx * 0.67 : dx),
      (a[1] + b[1]) / 2 + (view === 'wiring' ? dy * 0.8 : dy),
    ]
    const hvdc = id.startsWith('D')
    const color =
      e?.unavailable || (!e && open)
        ? tint.red
        : open || (loading == null && e?.kind !== 'coupler')
          ? tint.off
          : (loading ?? 0) > 100
            ? tint.red
            : (loading ?? 0) >= 80
              ? tint.amber
              : hvdc || e?.kind === 'transformer'
                ? tint.cyan
                : tint.mint
    list.push({
      id,
      a,
      b,
      c,
      color,
      e,
      loading,
      flow: p,
      open,
      hvdc,
      selected: id === selected,
      d: 'M' + a.join(' ') + ' Q' + c.join(' ') + ' ' + b.join(' '),
    })
  }
  for (const e of o.network.edges) {
    if (view === 'national' ? !/^X/.test(e.id) : prefix(e.id) !== area) continue
    if (view === 'scene' && e.id === area + 'C45') continue
    add(e.id, e.from, e.to, e.p, e.loading, e.unavailable || !e.positions.every(Boolean), e)
  }
  if (view === 'national')
    for (const d of o.dc) add(d.id, d.from, d.to, d.p, d.p == null ? null : (d.p / d.limit) * 100, !d.online)
  return list
}
export function stations(o: Live, view: View, area: string) {
  if (view === 'national')
    return Object.fromEntries(o.areas.map((a, i) => ['U' + i, [60 + a.x * 1080, 47 + a.y * 668] as XY]))
  const name = o.areas[area ? Number(area[1]) : 0]?.name ?? o.profile.short
  const layout = (districts as unknown as Record<string, Record<string, XY>>)[name]
  if (
    layout &&
    (o.network.buses.some((b) => b.id === area + 'B10') ||
      (name === '雪原' && !o.network.buses.some((b) => b.id === area + 'B7')))
  )
    return layout
  if (view === 'wiring')
    return {
      B1: [183, 155],
      B2: [188, 398],
      B3: [510, 127],
      B4: [488, 358],
      B5: [700, 358],
      B6: [915, 132],
      B7: [1018, 388],
      B8: [726, 568],
      B9: [346, 575],
    } as Record<string, XY>
  return loc as Record<string, XY>
}
function drawEnvironment(
  ctx: CanvasRenderingContext2D,
  t: number,
  angle: number,
  v: number,
  motion: SceneMotion,
  online: (id: string) => boolean
) {
  // Wind speed and thermal availability control the moving machinery.
  ctx.lineCap = 'round'
  for (const [i, [x, y, r]] of motion.wind.entries()) {
    const wind = online(motion.windIDs?.[i] ?? 'G3')
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(0.96, 0.88)
    ctx.rotate((wind ? angle : 0) + x * 0.48)
    for (let j = 0; j < 3; j++) {
      ctx.rotate((Math.PI * 2) / 3)
      ctx.beginPath()
      ctx.moveTo(-1, 1)
      ctx.lineTo(-r * 0.08, -r * 0.25)
      ctx.quadraticCurveTo(-r * 0.07, -r * 0.79, 1, -r)
      ctx.lineTo(r * 0.035, -r * 0.28)
      ctx.closePath()
      ctx.fillStyle = '#d1e8ee'
      ctx.fill()
      ctx.strokeStyle = '#a1b8d5'
      ctx.lineWidth = 0.5
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.fillStyle = '#fff'
    ctx.arc(0, 0, 2.3, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  for (const [i, [x, y, r]] of motion.steam.entries()) {
    if (!online(motion.steamIDs?.[i] ?? 'G2')) continue
    for (let k = 0; k < 11; k++) {
      const q = (k / 11 + t * 0.22) % 1
      const u = x + q * q * 32 + Math.sin(k * 5 + q * 3) * q * 10,
        h = y - q * 89
      const rad = r * (1.35 + q * 1.12)
      const gradient = ctx.createRadialGradient(u, h, 0, u, h, rad)
      gradient.addColorStop(0, 'rgba(208,233,241,' + 0.32 * (1 - q) + ')')
      gradient.addColorStop(1, 'rgba(197,230,246,0)')
      ctx.fillStyle = gradient
      ctx.fillRect(u - rad, h - rad, rad * 2, rad * 2)
    }
  }
  if (v > 12) {
    // Only show precipitation during the synthetic storm's high-wind interval.
    const intensity = Math.min(1, (v - 12) * 0.25)
    ctx.strokeStyle = 'rgba(193,224,255,' + intensity * 0.45 + ')'
    ctx.lineWidth = 1.05
    ctx.beginPath()
    for (let n = 0; n < 255; n++) {
      const fall = (t * (480 + (n % 83)) + n * 37) % 1080
      const x = ((n * 397 - fall * 0.29 + 1620) % 1620) - 181,
        y = fall - 178
      ctx.moveTo(x, y)
      ctx.lineTo(x - 4, y + 14)
    }
    ctx.stroke()
  }
  for (const path of motion.routes) {
    for (let j = 0; j < 3; j++) {
      // Roads may start above the viewport. Keep the phase positive for those routes.
      const phase = t * 0.076 + j * 0.36 + path[0][1] * 0.67
      const q = (phase - Math.floor(phase)) * (path.length - 1)
      const k = Math.floor(q),
        f = q - k
      const [x, y] = path[k],
        [a, b] = path[k + 1]
      ctx.fillStyle = j === 1 ? '#ff893d' : '#ffdd9e'
      ctx.fillRect(x + (a - x) * f, y + (b - y) * f, 2.9, 1.6)
    }
  }
}
// A continuous wind integral avoids teleporting particles at each new meter reading.
// Draw below electrical annotations, with one canvas path per depth plane.
function drawSnow(ctx: CanvasRenderingContext2D, t: number, drift: number, wind: number) {
  ctx.save()
  ctx.lineCap = 'round'
  const blizzard = Math.min(1, Math.max(0, (wind - 7) / 10))
  for (let layer = 0; layer < 3; layer++) {
    const depth = 0.68 + 0.45 * layer
    ctx.strokeStyle = 'rgba(248,253,255,' + (0.46 + layer * 0.12 + blizzard * 0.1) + ')'
    ctx.lineWidth = 1.85 * depth
    ctx.beginPath()
    const count = (300 + blizzard * 270) / (1 + layer * 0.55)
    for (let n = 0; n < count; n++) {
      const seed = n + 911 * layer
      const x = ((seed * 881.17 + drift * 7 * depth + Math.sin(t * 1.7 + seed * 0.27) * 12 + 35) % 1580) - 190
      const y = ((seed * 193.73 + t * depth * (42 + (seed % 29)) + Math.cos(t + seed) * 7 + 18) % 1060) - 170
      ctx.moveTo(x, y)
      ctx.lineTo(x + depth * (0.85 + 4 * blizzard), y + 1.4 * depth)
    }
    ctx.stroke()
  }
  ctx.restore()
}
function Motion({
  lines,
  view,
  o,
  area,
  motionOn,
  allCorridors,
}: Pick<MapProps, 'o' | 'view' | 'area' | 'motionOn'> & { lines: Path[]; allCorridors: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const elapsed = useRef({ time: 0, angle: 0, drift: 0, ms: 0 })
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    let frame = 0,
      last = -1000
    const connected = new Set(o.units.filter((u) => u.connected && u.p !== null && u.p > 0).map((u) => u.id))
    const online = (id: string) => connected.has(area + id)
    const scene = scenery(o, area)
    const weather = o.areaWeather?.[localName(o, area)] ?? o.weather
    const render = (ms: number) => {
      if (motionOn) frame = requestAnimationFrame(render)
      if (ms - last < 15 || document.hidden) return
      last = ms
      const clock = elapsed.current,
        dt = motionOn ? Math.min(0.05, (ms - clock.ms) * 0.001) : 0
      clock.ms = ms
      clock.time += dt
      clock.drift += dt * weather.wind
      clock.angle += dt * (0.32 + weather.wind * 0.075)
      const t = clock.time
      ctx.setTransform(1, 0, 0, 1, 180, 160)
      ctx.clearRect(-180, -160, 1560, 1040)
      if (view === 'scene')
        drawEnvironment(ctx, t, clock.angle, scene.key === 'harbor' ? weather.wind : 0, scene.motion, online)
      if (view === 'scene' && scene.key === 'ridge' && weather.temp < 0)
        drawSnow(ctx, t, clock.drift, weather.wind)
      for (const path of lines) {
        if (path.open || path.flow == null || Math.abs(path.flow) < 0.01) continue
        const { a, b } = path
        const length = Math.hypot(b[0] - a[0], b[1] - a[1])
        const speed = 0.25 + Math.min(0.5, Math.abs(path.flow) / 400)
        const quiet = view === 'national' && allCorridors && !priority(path)
        const count = Math.max(1, Math.floor(length / (quiet ? 138 : 61)))
        for (let i = 0; i < count; i++) {
          const f = (i + ((t * speed) % 1)) / count
          const q = path.flow > 0 ? f : 1 - f
          if (view !== 'national' && (q < 0.13 || q > 0.85)) continue
          const [x, y] = at(path, q),
            [u, v] = at(path, q + 0.01)
          ctx.save()
          ctx.translate(x, y)
          ctx.rotate(Math.atan2(v - y, u - x) + (path.flow < 0 ? Math.PI : 0))
          if (quiet) {
            ctx.globalAlpha = 0.74
            ctx.scale(0.88, 0.88)
          }
          ctx.shadowColor = path.color
          ctx.shadowBlur = 6
          ctx.beginPath()
          ctx.moveTo(-5, -4)
          ctx.lineTo(4, 0)
          ctx.lineTo(-5, 4)
          ctx.lineTo(-2, 0)
          ctx.closePath()
          ctx.fillStyle = '#f5ffff'
          ctx.fill()
          ctx.restore()
        }
      }
    }
    frame = requestAnimationFrame(render)
    return () => cancelAnimationFrame(frame)
  }, [lines, o, area, view, motionOn, allCorridors])
  return <canvas className="mapMotion" ref={canvas} width="1560" height="1040" />
}
// All artwork is drawn in the same 1200 × 720 projection as data/layout.json.
type SceneMotion = typeof harborMotion & { windIDs?: string[]; steamIDs?: string[] }
const landscapes = import.meta.glob<string>(['./art/*.webp', '!./art/B*.webp', '!./art/atlas.webp'], {
  eager: true,
  import: 'default',
})
const tracks = import.meta.glob<SceneMotion>('./scenes/*.json', { eager: true, import: 'default' })
export function scenery(o: Live, area: string) {
  const key = places[localName(o, area)]?.model ?? 'harbor'
  const image = key === 'harbor' ? harbor : landscapes['./art/' + key + '.webp']
  return {
    key,
    image: image ?? '',
    motion:
      key === 'harbor'
        ? harborMotion
        : (tracks['./scenes/' + key + '.json'] ?? { wind: [], steam: [], routes: [] }),
  }
}
export default function GridMap(props: MapProps) {
  return props.view === 'all' ? <FullNetwork key={props.o.id} {...props} /> : <LocalMap {...props} />
}
function ChannelKey({ active, total, expanded }: { active: Path[]; total: number; expanded: boolean }) {
  const dc = active.filter((l) => l.hvdc).length
  const [show, setShow] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!show) return
    const close = (ev: globalThis.PointerEvent) => {
      if (!box.current?.contains(ev.target as Node)) setShow(false)
    }
    const escape = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setShow(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [show])
  return (
    <div ref={box} className="channelKey">
      <button aria-label="通道显示说明" aria-expanded={show} onClick={() => setShow((v) => !v)}>
        <small>
          {active.length - dc} 条交流 · {dc} 条直流
        </small>
        <CircleHelp />
      </button>
      {show && (
        <aside role="note" className="channelGuide">
          <strong>
            {expanded ? '全部潮流' : '重点高亮'} · {active.length - dc} 条交流 + {dc} 条直流
          </strong>
          <p>重点跟随任务、选中的省份和断面。直流、负载率达 80%、断开或量测异常的通道始终高亮。</p>
          <p>点击细线可将它点亮。切到全部可比较 {total} 条省间通道的潮流方向和读数。</p>
          <small>两档都计算全网，省内线路请在「全网拓扑」查看。</small>
        </aside>
      )}
    </div>
  )
}
function LocalMap(props: MapProps) {
  const language = useLocale()
  const { o, view, area, showProvince, selected, select, open, filter, reset } = props
  const el = useRef<HTMLDivElement>(null)
  const fingers = useRef(new Map<number, XY>())
  const drag = useRef<{
    x: number
    y: number
    distance: number
    camera: { x: number; y: number; k: number }
  } | null>(null)
  const moved = useRef(false)
  type Link = { source: string; x: number; y: number; to: string; tx: number; ty: number }
  const grip = useRef<Link | undefined>(undefined)
  const [ribbon, draw] = useState<Link>()
  const link = (x: number, y: number) => {
    const c = grip.current
    if (!c || !el.current) return
    const box = el.current.getBoundingClientRect()
    const match = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-generator]')
    const id = match?.dataset.generator
    const hit = id && id !== c.source && props.redispatch?.ids.includes(id) ? id : ''
    const rect = hit && match?.querySelector('.nodeBox')?.getBoundingClientRect()
    return {
      ...c,
      to: hit,
      tx: (rect ? rect.left + rect.width / 2 : x) - box.left,
      ty: (rect ? rect.top + rect.height / 2 : y) - box.top,
    }
  }
  useEffect(() => {
    grip.current = undefined
    draw(undefined)
  }, [reset, view, area, o.id])
  const initial = props.lens?.view === view && props.lens.area === area ? props.lens : undefined
  const [dim, setDim] = useState([1000, 730]),
    [camera, setCam] = useState(initial?.camera ?? { x: 0, y: 0, k: 1 })
  const [hover, setHover] = useState('')
  const [expanded, expand] = useState(initial?.expanded ?? false)
  const [dragging, setDrag] = useState(false)
  useLayoutEffect(() => {
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect
      setDim([r.width, r.height])
    })
    ro.observe(el.current!)
    return () => ro.disconnect()
  }, [])
  const home = () => setCam({ x: 0, y: 0, k: 1 })
  const lastView = useRef({ view, area, reset })
  useLayoutEffect(() => {
    const prev = lastView.current
    if (prev.view !== view || prev.area !== area || prev.reset !== reset) home()
    lastView.current = { view, area, reset }
  }, [view, area, reset])
  useEffect(() => {
    if (!dragging) props.remember?.({ view, area, camera, expanded })
  }, [view, area, camera, expanded, dragging, props.remember])
  const [width, height] = dim
  const portrait = width <= 560 && height > 450
  const compact = height < 370
  const scale =
    Math.max(0.25, Math.min(width / (portrait ? 880 : 1200), (height - (compact ? 54 : 97)) / 666)) * camera.k
  const scaleX = portrait
    ? (width / 1150) * camera.k
    : Math.max(scale, Math.min(scale * 1.16, (width / 1200) * camera.k))
  const high = portrait || compact
  const pan = (x: number, y: number, k: number) => {
    const mx = width * (0.12 + (k - 1) * 0.54),
      my = height * (0.15 + (k - 1) * 0.56)
    setCam({ x: Math.min(mx, Math.max(-mx, x)), y: Math.min(my, Math.max(-my, y)), k })
  }
  const zoom = (delta: number, x = 0, y = 0) => {
    const k = Math.max(0.9, Math.min(3.6, camera.k * delta))
    pan(x + ((camera.x - x) * k) / camera.k, y + ((camera.y - y) * k) / camera.k, k)
  }
  function gesture() {
    const [a, b] = [...fingers.current.values()]
    if (!a) return null
    const rect = el.current!.getBoundingClientRect()
    const x = (b ? (a[0] + b[0]) / 2 : a[0]) - rect.left - width / 2
    const y = (b ? (a[1] + b[1]) / 2 : a[1]) - rect.top - height / 2 + 11
    return { x, y, distance: b ? Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1])) : 0, camera }
  }
  function start(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || fingers.current.size >= 2) return
    if (!fingers.current.size) moved.current = false
    const button = (e.target as Element).closest<HTMLElement>('[data-generator]')
    const unit = button?.dataset.generator
    const rect = button?.querySelector('.nodeBox')?.getBoundingClientRect()
    if (unit && rect && props.redispatch?.ids.includes(unit) && !fingers.current.size) {
      const box = el.current!.getBoundingClientRect()
      grip.current = {
        source: unit,
        x: rect.left + rect.width / 2 - box.left,
        y: rect.top + rect.height / 2 - box.top,
        to: '',
        tx: 0,
        ty: 0,
      }
    } else {
      grip.current = undefined
      draw(undefined)
    }
    fingers.current.set(e.pointerId, [e.clientX, e.clientY])
    if (!(e.target as Element).closest('button,[role=button]')) e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = gesture()
    if (fingers.current.size === 2) moved.current = true
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const from = drag.current
    if (!from || !fingers.current.has(e.pointerId)) return
    fingers.current.set(e.pointerId, [e.clientX, e.clientY])
    const to = gesture()!
    if (!moved.current && Math.hypot(from.x - to.x, from.y - to.y) < 5) return
    moved.current = true
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId)
    if (grip.current) {
      draw(link(e.clientX, e.clientY))
      return
    }
    const k = from.distance
      ? Math.min(3.6, Math.max(0.9, (from.camera.k * to.distance) / from.distance))
      : from.camera.k
    setDrag(true)
    pan(
      to.x + ((from.camera.x - from.x) * k) / from.camera.k,
      to.y + ((from.camera.y - from.y) * k) / from.camera.k,
      k
    )
  }
  function release(e: PointerEvent<HTMLDivElement>) {
    if (!fingers.current.delete(e.pointerId)) return
    if (grip.current) {
      const pair = moved.current && e.type === 'pointerup' && link(e.clientX, e.clientY)
      if (pair && pair.to) props.redispatch?.couple(pair.source, pair.to)
      grip.current = undefined
      draw(undefined)
    }
    drag.current = gesture()
    if (!drag.current) setDrag(false)
  }
  const points = useMemo(() => stations(o, view, area), [view, area, o.id])
  const allLines = useMemo(() => paths(o, view, area, selected, points), [o, view, area, selected, points])
  const focusLines = useMemo(
    () => (view === 'national' ? focusedLines(o, selected, allLines) : allLines),
    [o, view, selected, allLines]
  )
  // Keep the whole topology interactive, but animate and label just the
  // foreground. Paint muted paths first so they cannot intercept a crossing.
  const lit = useMemo(() => new Set(focusLines.map((p) => p.id)), [focusLines])
  const lines = useMemo(
    () =>
      expanded || view !== 'national' ? allLines : [...allLines.filter((p) => !lit.has(p.id)), ...focusLines],
    [expanded, view, allLines, lit, focusLines]
  )
  const activeLines = expanded ? allLines : focusLines
  const plan = props.projection?.result
  // Only the four strongest changes get numeric annotations. Changing a
  // forecast never overwrites a live meter or hides an existing alarm.
  const impact = useMemo(() => {
    const changed = new Map<string, string>()
    if (!plan) return changed
    const ranked = allLines
      .flatMap((l) => {
        const after = plan.edges[l.id]
        if (!after || (!l.open && l.flow == null) || (!after.open && after.p == null)) return []
        const before = l.open ? 0 : Math.abs(l.flow!)
        const projected = after.open ? 0 : Math.abs(after.p!)
        const diff = projected - before
        const switched = l.open !== after.open
        if (!switched && Math.abs(diff) < 1) return []
        const caption = switched ? (after.open ? '拟断开' : '拟接通') : (diff > 0 ? '+' : '') + num(diff, 0)
        return [{ key: l.id, caption, weight: (switched ? 1e6 : 0) + Math.abs(diff) }]
      })
      .sort((a, b) => b.weight - a.weight)
    for (const c of ranked.slice(0, 4)) changed.set(c.key, c.caption)
    return changed
  }, [plan, allLines])
  const scene = view === 'scene',
    national = view === 'national'
  const provinceIndex = area ? Number(area[1]) : 0
  const environment = scenery(o, area)
  const weather = o.areaWeather?.[localName(o, area)] ?? o.weather
  const art = national ? atlas : environment.image
  const terrain = national ? 'atlas' : environment.key
  const [loadedArt, markArt] = useState<{ src: string; ok: boolean }>()
  const [attempt, retry] = useState(0)
  const failed = loadedArt?.src === art && !loadedArt.ok
  const preview = hosted && (loadedArt?.src !== art || failed) ? sceneCard(terrain) : undefined
  const displayedName = o.areas[provinceIndex]?.name ?? o.profile.name
  const localExchange = o.network.edges.find((e) => e.id === 'TU' + provinceIndex)
  const shown = lines.find((e) => e.id === hover)
  const key = splitId(selected.split(':')[0])
  const selection = splitId(o.units.find((u) => u.id === selected)?.bus ?? key)
  const twin = !!o.network.edges.find((e) => e.id === area + 'C45' && e.kind === 'coupler')
  const centered = twin && (selection === 'B4' || selection === 'B5' || selection === 'C45')
  const major = priorityAlarms(o).filter(
    (a) => a.acked === null && (a.level === 'critical' || (o.mission?.budget && a.id.startsWith('derate:')))
  )
  useLayoutEffect(() => {
    const parent = el.current
    if (!parent || dragging) return
    const candidates = new Map<string, LabelPath>()
    for (const l of lines)
      candidates.set(l.id, {
        priority: l.selected || l.id === hover ? 3 : priority(l) ? 2 : 0,
        anchor: tagAt(l.id),
        point: (t) => at(l, t),
      })
    const arrange = () => placeLabels(parent, candidates)
    arrange()
    if (document.fonts.status === 'loading') {
      document.fonts.addEventListener('loadingdone', arrange)
      return () => document.fonts.removeEventListener('loadingdone', arrange)
    }
  }, [dim, view, lines, dragging, camera, filter, expanded, hover, language])
  const source = ribbon?.source ?? props.redispatch?.pair?.from
  const sink = ribbon?.to ?? props.redispatch?.pair?.to
  const allowed = (k: string) => {
    const b = o.network.buses.find((b) => b.id === area + k)
    return (
      national ||
      ((!filter.region || filter.region === b?.region) && (!filter.kv || filter.kv === String(b?.kv)))
    )
  }
  return (
    <div
      ref={el}
      className={'map ' + view + ' ' + (dragging ? 'isDragging' : '')}
      onWheel={(e) => {
        const r = el.current!.getBoundingClientRect()
        zoom(
          Math.exp(-Math.sign(e.deltaY) * 0.15),
          e.clientX - r.left - width / 2,
          e.clientY - r.top - height / 2
        )
      }}
    >
      {scene && <img draggable="false" className="fillMap" src={preview ?? art} alt="" />}
      {preview && (scene || national) && !failed && (
        <span className="terrainLoading" role="status">
          <i className="waitSpin" aria-hidden="true" />
          正在载入高清地形
        </span>
      )}
      {hosted && (scene || national) && failed && (
        <button
          type="button"
          className="terrainRetry"
          onClick={() => {
            markArt(undefined)
            retry((v) => v + 1)
          }}
        >
          地形图加载失败 · 重试高清
        </button>
      )}
      <div
        className="mapViewport"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={release}
        onPointerLeave={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) release(e)
        }}
        onClickCapture={(e) => {
          if (moved.current && e.detail > 0) {
            e.preventDefault()
            e.stopPropagation()
          }
        }}
      >
        <div
          className="world"
          style={
            {
              transform:
                'translate3d(' +
                (width / 2 - 600 * scaleX + camera.x) +
                'px,' +
                (height / 2 - 360 * scale + camera.y + (portrait ? 10 : compact ? 4 : -11)) +
                'px,0) scale(' +
                scaleX +
                ',' +
                scale +
                ')',
              '--label-scale': Math.max(0.8, Math.min(high ? 2.22 : 1.65, 1 / Math.min(scale, 1.22))),
              '--label-x': Math.max(0.74, Math.min(high ? 2.16 : 1.58, 1 / Math.min(scaleX, 1.22))),
            } as CSSProperties
          }
        >
          {(scene || national) && (
            <>
              {preview && (
                <img
                  key={terrain}
                  className={'mapArt terrainPreview ' + terrain}
                  draggable="false"
                  src={preview}
                  fetchPriority="high"
                  alt=""
                />
              )}
              <img
                key={terrain + attempt}
                draggable="false"
                src={art}
                className={'mapArt ' + terrain}
                alt={national ? '瀚海互联经营区地形图' : displayedName + '立体沙盘'}
                fetchPriority={hosted ? 'auto' : 'high'}
                decoding={hosted ? 'async' : 'auto'}
                style={failed ? { opacity: 0 } : undefined}
                onLoad={
                  hosted
                    ? async (event) => {
                        const image = event.currentTarget
                        // The HTTP response can arrive a frame before the browser paints a large WebP.
                        // Keep the preview underneath through decode. Ignore any image replaced mid-flight.
                        try {
                          await image.decode()
                          requestAnimationFrame(() => {
                            if (image.isConnected) markArt({ src: art, ok: true })
                          })
                        } catch {
                          if (image.isConnected) markArt({ src: art, ok: false })
                        }
                      }
                    : undefined
                }
                onError={hosted ? () => markArt({ src: art, ok: false }) : undefined}
              />
            </>
          )}
          {scene &&
            Object.entries(points).map(([id, [x, y]]) => {
              const zone = o.zones[area + id]
              const on = centered ? ['B4', 'B5'].includes(id) : selection === id
              if (twin && id === 'B5') return null
              return (
                <div
                  key={id}
                  style={
                    {
                      left: twin && id === 'B4' ? 595 : x,
                      top: y - 4,
                      '--rad': id === 'B1' ? 155 : id === 'B6' ? 200 : id === 'B2' || id === 'B8' ? 195 : 176,
                    } as CSSProperties
                  }
                  className={
                    'selection ' +
                    (on ? 'on ' : '') +
                    (zone?.unserved ? 'blackout ' : '') +
                    (zone?.unknown ? 'unknown ' : '')
                  }
                >
                  {on && <i />}
                </div>
              )
            })}
          <svg className="worldSvg" viewBox="0 0 1200 720">
            {lines.map((l) => {
              const hit = l.id === hover || l.selected
              const muted = national && !expanded && !lit.has(l.id)
              const quiet = muted && !hit
              const highlight = national && !expanded && !muted
              const stroke = quiet ? Math.max(2.85, 1.7 / scale) : lineWidth(l) + (highlight ? 2.15 : 0)
              const cue = quiet && l.flow != null && Math.abs(l.flow) > 0.01
              const [x, y] = at(l, 0.55),
                [u, v] = at(l, 0.56)
              const heading = (Math.atan2(v - y, u - x) * 180) / Math.PI + ((l.flow ?? 0) < 0 ? 180 : 0)
              const glow = !quiet && !l.open && (!national || highlight || hit || priority(l))
              const main = l.open ? '9 8' : l.hvdc ? '14 4' : undefined
              return (
                <g
                  key={l.id}
                  data-corridor={national ? l.id : undefined}
                  data-emphasis={national ? (muted ? 'context' : highlight ? 'focus' : 'normal') : undefined}
                  className={'path ' + (hit ? 'hit' : '')}
                  fill="none"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  opacity={l.e && !allowed(splitId(l.e.from)) && !allowed(splitId(l.e.to)) ? 0.2 : 1}
                >
                  <path
                    d={l.d}
                    stroke="#03131d"
                    strokeWidth={stroke + (quiet ? 4.2 : 5)}
                    opacity={quiet ? '.92' : '.77'}
                  />
                  {glow && (
                    <>
                      <path
                        d={l.d}
                        stroke={l.color}
                        strokeWidth={hit ? 22 : highlight ? 20 : 14}
                        opacity={highlight ? 0.2 : 0.15}
                      />
                      <path
                        d={l.d}
                        stroke={l.color}
                        strokeWidth={hit ? 13 : highlight ? 10 : 7}
                        opacity=".23"
                      />
                    </>
                  )}
                  <path
                    d={l.d}
                    data-track={quiet ? 'connected' : undefined}
                    stroke={quiet ? '#78d9c6' : l.color}
                    strokeWidth={stroke}
                    strokeDasharray={main}
                  />
                  {impact.has(l.id) && (
                    <path
                      className="ghostPath"
                      d={l.d}
                      stroke="#e6c0ff"
                      strokeWidth={stroke + 2}
                      strokeDasharray="6 12"
                      pointerEvents="none"
                    />
                  )}
                  {(l.e?.unavailable || (!l.e && l.open)) &&
                    [0.23, 0.77].map((t) => {
                      const [px, py] = at(l, t)
                      return (
                        <g
                          className="faultBeacon"
                          key={t}
                          transform={'translate(' + px + ' ' + py + ')'}
                          pointerEvents="none"
                        >
                          <circle r="11" className="echo" />
                          <circle r="8.5" />
                          <path d="M-3 -3 L3 3 M-3 3 L3 -3" stroke="#ffede2" strokeWidth="2.3" />
                        </g>
                      )
                    })}
                  {cue && (
                    <path
                      d="M-5,-5 L5,0 -5,5"
                      fill="#9ef3e1"
                      stroke="#081a24"
                      strokeWidth="1.4"
                      transform={'translate(' + x + ' ' + y + ') rotate(' + heading + ')'}
                    />
                  )}
                  {glow && (
                    <path d={l.d} stroke="#edffff" strokeWidth={highlight ? 1.3 : 0.82} opacity=".79" />
                  )}
                  {l.e &&
                    view === 'wiring' &&
                    l.e.kind === 'line' &&
                    l.e.positions.map((closed, i) => {
                      const [x, y] = at(l, i ? 0.8 : 0.2)
                      return (
                        <rect
                          key={i}
                          x={x - 6}
                          y={y - 6}
                          width={12}
                          height={12}
                          rx="1"
                          stroke={l.color}
                          strokeWidth={2}
                          fill={closed ? l.color : '#0c1722'}
                        />
                      )
                    })}
                  <path
                    d={l.d}
                    stroke="transparent"
                    strokeWidth="28"
                    className="wireHit"
                    role="button"
                    tabIndex={0}
                    aria-label={(l.e?.name ?? l.id) + ' 线路详情'}
                    onFocus={() => setHover(l.id)}
                    onBlur={() => setHover('')}
                    onPointerEnter={() => setHover(l.id)}
                    onPointerLeave={() => setHover('')}
                    onClick={() => select(l.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') select(l.id)
                    }}
                  />
                </g>
              )
            })}
          </svg>
          <Motion {...props} lines={activeLines} allCorridors={national && expanded} />
          {(plan ? allLines : activeLines).map((l) => {
            if (plan && !impact.has(l.id) && !activeLines.includes(l)) return null
            if (!filter.flows && !l.selected && !l.open && !l.e?.unavailable && !impact.has(l.id)) return null
            const [x, y] = at(l, tagAt(l.id))
            return (
              <button
                key={l.id}
                data-link={l.id}
                aria-label={(l.e?.name ?? o.dc.find((d) => d.id === l.id)?.name ?? l.id) + ' 潮流标签'}
                style={{ left: x, top: y, '--wire': l.color } as CSSProperties}
                className={
                  'wireTag ' +
                  (l.hvdc ? 'hvdc ' : '') +
                  (l.open ? 'open ' : '') +
                  (l.selected ? 'chosen ' : '') +
                  (l.e?.unavailable || (!l.e && l.open) || (l.loading ?? 0) > 100 ? 'danger' : '')
                }
                onClick={() => select(l.id)}
                onMouseEnter={() => setHover(l.id)}
                onMouseLeave={() => setHover('')}
              >
                {impact.has(l.id) && <span className="ghostLabel">{impact.get(l.id)}</span>}
                {l.open ? (
                  <>
                    <Unplug size={12} />
                    {l.e?.unavailable || !l.e ? '跳闸' : '断开'}
                  </>
                ) : l.e?.kind === 'coupler' ? (
                  '母联'
                ) : (
                  <>
                    {l.hvdc ? '直流 ' : ''}
                    {num(l.flow == null ? null : Math.abs(l.flow), 0)}
                    <small> MW</small>
                  </>
                )}
              </button>
            )
          })}
          {national
            ? o.areas.map((a, i) => {
                const [x, y] = points['U' + i],
                  e = o.network.edges.find((l) => l.id === 'TU' + i)!
                const chosen = selected === e.id || selected === e.from
                const duty = o.authority?.desks.includes(a.id)
                  ? o.authority.lead === 'N'
                    ? '协同'
                    : '本席'
                  : ''
                const p = i ? a.id + '-' : ''
                const alerts = o.alarms.filter(
                  (w) => /^(B|G|L|T57|C45)/.test(splitId(w.target)) && prefix(w.target) === p
                )
                const unknown = e.p == null || o.zones[p + 'B9'].unknown > 0
                return (
                  <div
                    key={i}
                    className={
                      'province ' +
                      (chosen ? 'chosen ' : '') +
                      (unknown ? 'unknown ' : alerts.length ? 'affected ' : '')
                    }
                    style={{ left: x, top: y }}
                  >
                    <button onClick={() => select(e.id)} aria-label={a.name + '省交换详情'}>
                      <b>
                        {a.name}省{' '}
                        {alerts.length > 0 ? (
                          <TriangleAlert size={13} />
                        ) : (
                          duty && <i className="dutyBadge">{duty}</i>
                        )}
                      </b>
                      <small>
                        {e.p == null
                          ? '交换未知'
                          : (e.p > 0 ? '受入 ' : '送出 ') + num(Math.abs(e.p), 0) + ' MW'}
                      </small>
                    </button>
                    <button
                      title={'查看' + a.name + '省网 · ' + (duty ? '可调度' : '仅监视') + ' · 保留当前任务'}
                      aria-label={'查看' + a.name + '省网'}
                      onClick={() => showProvince(i)}
                    >
                      <ArrowUpRight size={15} />
                    </button>
                  </div>
                )
              })
            : Object.entries(points).map(([id, [x, y]]) => {
                if (scene && twin && id === 'B5') return null
                const bid = area + id,
                  asset = o.units.find((u) => u.bus === bid)?.id ?? bid,
                  b = o.network.buses.find((b) => b.id === bid)
                if (!b) return null
                const u = o.units.find((u) => u.id === asset),
                  z = o.zones[bid]
                const curtailed = u && u.online && u.cap < u.max - 0.001
                const center = scene && twin && id === 'B4',
                  on = center ? centered : selection === id
                const alarm = o.alarms.some((a) => a.target === bid || a.target === asset)
                const icon = u
                    ? /光热|光伏/.test(u.type)
                      ? Sun
                      : nodeIcon[/风/.test(u.type) ? 'B6' : /水|抽蓄/.test(u.type) ? 'B1' : 'B2']
                    : id === 'B9'
                      ? nodeIcon.B9
                      : b.critical
                        ? nodeIcon.B7
                        : /工业|园区|钢铁|铝业|冶炼/.test(b.name)
                          ? nodeIcon.B8
                          : nodeIcon.B3,
                  Icon = alarm ? TriangleAlert : (icon ?? RadioTower)
                const value = !scene
                  ? b.missing
                    ? '缺测'
                    : b.vm == null
                      ? '—'
                      : num(b.vm, 3) + ' pu'
                  : u
                    ? num(u.p, 0) + ' MW'
                    : id === 'B9'
                      ? localExchange
                        ? localExchange.pt == null
                          ? '交换未知'
                          : (localExchange.pt <= 0 ? '受入 ' : '送出 ') +
                            num(Math.abs(localExchange.pt), 0) +
                            ' MW'
                        : num(o.summary.external, 0) + ' MW'
                      : center || id === 'B3'
                        ? num(b.vm == null ? null : b.vm * b.kv, 1) + ' kV'
                        : num(z.demand - z.unserved, 0) + ' MW'
                const invalid = !b.supply
                  ? '失电'
                  : b.supply === 2
                    ? '孤岛未验证'
                    : b.missing
                      ? '缺测'
                      : !o.summary.valid
                        ? '未知'
                        : u && !u.online
                          ? '退出'
                          : null
                const text = center
                  ? b.name.split(' · ').at(-1)?.replace(/ Ⅰ$/, '')
                  : b.name.split(' · ').at(-1)
                return (
                  <button
                    key={id}
                    className={
                      'mapNode ' +
                      (source === asset
                        ? 'lowerUnit '
                        : sink === asset
                          ? 'raiseUnit '
                          : ribbon && props.redispatch?.ids.includes(asset)
                            ? 'canPair '
                            : '') +
                      (on ? 'chosen ' : '') +
                      (invalid || alarm ? 'danger ' : '') +
                      (!allowed(id) ? 'dim ' : '') +
                      (!filter.labels && !on ? 'compact' : '')
                    }
                    style={
                      {
                        left: center ? 595 : x,
                        top: y,
                        '--type': colors[id] ?? '#7be4e7',
                      } as CSSProperties
                    }
                    data-generator={u?.id}
                    title={
                      props.redispatch?.ids.includes(asset) ? '点击拟令 · 拖向另一电厂可调配出力' : undefined
                    }
                    aria-label={b.name + ' 设备详情'}
                    onClick={() => select(asset)}
                  >
                    <span className="nodeTarget" />
                    <i className="pin" />
                    <span className="nodeBox">
                      <span className="typeBox">
                        <Icon size={16} strokeWidth={2.2} />
                      </span>
                      {plan &&
                        plan.zones[bid] != null &&
                        Boolean(z.unserved) !== Boolean(plan.zones[bid]) && (
                          <span className="ghostLabel">{plan.zones[bid] ? '拟失电' : '拟复电'}</span>
                        )}
                      {curtailed && <span className="cutPower">降额 · {num(u.cap, 0)} MW</span>}
                      <b>{text}</b>
                      <span className="nodeValue">{invalid || value}</span>
                    </span>
                  </button>
                )
              })}
          {scene && twin && (
            <button
              className={'tieChip ' + (key === 'C45' ? 'chosen' : '')}
              aria-label={o.network.edges.find((x) => x.id === area + 'C45')?.name + '开关'}
              style={{ left: 595, top: 319 }}
              onClick={() => select(area + 'C45')}
            >
              <i
                className={o.network.edges.find((x) => x.id === area + 'C45')?.positions[0] ? 'closed' : ''}
              />
              母联
            </button>
          )}
          {shown && (
            <div
              className="wireTooltip"
              style={{ left: at(shown, tagAt(shown.id))[0], top: at(shown, tagAt(shown.id))[1] - 34 }}
            >
              <strong>{shown.e?.name ?? o.dc.find((d) => d.id === shown.id)?.name ?? shown.id}</strong>{' '}
              {shown.e ? lineStatus(shown.e) : shown.open ? '直流退出' : '直流输送'}
              {!shown.open && (
                <>
                  {' '}
                  · {num(shown.flow == null ? null : Math.abs(shown.flow), 0)} MW · {num(shown.loading)}%
                </>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="mapShade" />
      {ribbon && (
        <svg className="powerRibbon" aria-hidden="true">
          <defs>
            <linearGradient
              id="transferGuide"
              gradientUnits="userSpaceOnUse"
              x1={ribbon.x}
              y1={ribbon.y}
              x2={ribbon.tx}
              y2={ribbon.ty}
            >
              <stop stopColor="#ffbd71" />
              <stop offset="1" stopColor={ribbon.to ? '#69ffd0' : '#b0d4ee'} />
            </linearGradient>
          </defs>
          <path
            d={
              'M' +
              ribbon.x +
              ' ' +
              ribbon.y +
              ' Q' +
              (ribbon.x + ribbon.tx) / 2 +
              ' ' +
              ((ribbon.y + ribbon.ty) / 2 - 48) +
              ' ' +
              ribbon.tx +
              ' ' +
              ribbon.ty
            }
            stroke="url(#transferGuide)"
            strokeLinecap="round"
            strokeWidth="3"
            fill="none"
            strokeDasharray="8 7"
          />
          <circle cx={ribbon.x} cy={ribbon.y} r="11" fill="#543221" stroke="#ffbd71" strokeWidth="2" />
          <path d={'M' + (ribbon.x - 5) + ' ' + ribbon.y + 'h10'} stroke="#ffbd71" strokeWidth="2" />
          <circle cx={ribbon.tx} cy={ribbon.ty} r="11" fill="#0b493d" stroke="#68ffd9" strokeWidth="2" />
          <path
            d={'M' + (ribbon.tx - 5) + ' ' + ribbon.ty + 'h10m-5 -5v10'}
            stroke="#69ffd0"
            strokeWidth="2"
          />
        </svg>
      )}
      <div className="mapTools">
        <IconButton title="搜索设备 ( / )" onClick={() => open('search')}>
          <Search />
        </IconButton>
        <IconButton title="图层与筛选" onClick={() => open('layers')} active={!!(filter.kv || filter.region)}>
          <Layers3 />
        </IconButton>
        <hr />
        <IconButton title="放大" onClick={() => zoom(1.25)}>
          <ZoomIn />
        </IconButton>
        <IconButton title="缩小" onClick={() => zoom(0.8)}>
          <ZoomOut />
        </IconButton>
        <IconButton title="复位视角" onClick={home}>
          <Scan />
        </IconButton>
      </div>
      <div className="mapBottom">
        <Modes {...props} />
        {national && (
          <div className="mapModes nationalDensity" role="group" aria-label="省间通道显示范围">
            <button
              aria-label="重点潮流"
              title="高亮任务与选中省份的联络线、直流、重载、断开及异常通道。点细线可查看详情。"
              className={!expanded ? 'selected' : ''}
              aria-pressed={!expanded}
              onClick={() => {
                setHover('')
                expand(false)
              }}
            >
              {language === 'en' ? (
                'Priority'
              ) : (
                <>
                  重点<span>高亮</span>
                </>
              )}
              <b>{focusLines.length}</b>
            </button>
            <button
              aria-label="全部潮流"
              title="展开八省间全部交流联络线和直流通道。省内线路请在全网拓扑查看。"
              className={expanded ? 'selected' : ''}
              aria-pressed={expanded}
              onClick={() => {
                setHover('')
                expand(true)
                if (!filter.flows) props.setFilter({ ...filter, flows: true })
              }}
            >
              {language === 'en' ? (
                <>
                  All<span>flows</span>
                </>
              ) : (
                <>
                  全部<span>潮流</span>
                </>
              )}
              <b>{allLines.length}</b>
            </button>
            <ChannelKey active={activeLines} total={allLines.length} expanded={expanded} />
          </div>
        )}
        <div className="legend">
          <span>
            <i />
            正常
          </span>
          <span>
            <i />
            重载
          </span>
          <span>
            <i />
            越限
          </span>
          <span>
            <i />
            断开
          </span>
        </div>
        <div className="weather">
          {environment.key === 'ridge' && weather.temp < 0 ? (
            <Snowflake aria-label="雪原山口风雪" />
          ) : (
            <CloudSun />
          )}
          {num(weather.temp)}°C <Wind />
          {num(weather.wind)} m/s
        </div>
      </div>
      {plan ? (
        <button className="incident simulated" onClick={props.hideProjection}>
          推演 {props.projection?.label} · +{plan.end.t - plan.start}s · 潮流幅值变化 MW　×
        </button>
      ) : (
        major.length > 0 && (
          <button className="incident" onClick={() => select(major[0].target)}>
            <TriangleAlert size={16} />
            {major[0].text}
            <ChevronsRight size={16} />
          </button>
        )
      )}
    </div>
  )
}
