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
  Layers3,
  Map as MapIcon,
  Workflow,
  Earth,
  ArrowUpRight,
  Unplug,
  RadioTower,
  CloudSun,
  Wind,
  ChevronDown,
  ChevronsRight,
  TriangleAlert,
} from 'lucide-react'
import layout from '../../data/layout.json'
import art from './art/harbor.webp'
import motion from './scene.json'
import type { Live } from '../../engine/runtime'
import type { EdgeView } from '../../engine/instruments'
import {
  IconButton,
  nodeIcon,
  genMap,
  busMap,
  num,
  lineStatus,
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
  D10: [5, -210],
  D23: [0, -104],
}
const loc = layout as Record<string, number[]>
const tint = { mint: '#51f6cd', cyan: '#54daff', amber: '#ffbd56', red: '#ff6357', off: '#98a9b8' }
const at = ({ a, b, c }: Path, t: number): XY => [
  (1 - t) ** 2 * a[0] + 2 * t * (1 - t) * c[0] + t * t * b[0],
  (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * c[1] + t * t * b[1],
]
const tagAt = (id: string) =>
  (({ L12: 0.56, L48: 0.63, L29: 0.69, L65: 0.61, L34: 0.56 }) as Record<string, number>)[splitId(id)] ?? 0.5
const lineWidth = (e: Path) => (e.selected ? 4.6 : e.open ? 1.9 : 3.1)
const colors: Record<string, string> = {
  B1: '#4ae4ff',
  B2: '#ffb860',
  B6: '#74e9ff',
  B7: '#9fbeff',
  B8: '#c2b0ff',
}
export type MapProps = {
  o: Live
  view: View
  setView: (v: View) => void
  area: string
  setArea: (a: string) => void
  selected: string
  select: (id: string) => void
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
      flow: p,
      open,
      hvdc,
      selected: id === selected,
      d: 'M' + a.join(' ') + ' Q' + c.join(' ') + ' ' + b.join(' '),
    })
  }
  for (const e of o.network.edges) {
    if (view === 'national' ? !/^X/.test(e.id) : prefix(e.id) !== area) continue
    if (view === 'scene' && e.kind === 'coupler') continue
    add(e.id, e.from, e.to, e.p, e.loading, e.unavailable || !e.positions.every(Boolean), e)
  }
  if (view === 'national')
    for (const d of o.dc) add(d.id, d.from, d.to, d.p, d.p == null ? null : (d.p / d.limit) * 100, !d.online)
  return list
}
function stations(o: Live, view: View) {
  if (view === 'national')
    return Object.fromEntries(o.areas.map((a, i) => ['U' + i, [60 + a.x * 1080, 47 + a.y * 668] as XY]))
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
function drawEnvironment(ctx: CanvasRenderingContext2D, t: number, v: number, steam: boolean, wind: boolean) {
  // Wind speed and thermal availability control the moving machinery.
  ctx.lineCap = 'round'
  for (const [x, y, r] of motion.wind) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(0.96, 0.88)
    ctx.rotate((wind ? t * (0.32 + v * 0.075) : 0) + x * 0.48)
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
  if (steam)
    for (const [x, y, r] of motion.steam) {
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
  for (const path of motion.routes) {
    for (let j = 0; j < 3; j++) {
      const q = ((t * 0.076 + j * 0.36 + path[0][1] * 0.67) % 1) * (path.length - 1)
      const k = Math.floor(q),
        f = q - k
      const [x, y] = path[k],
        [a, b] = path[k + 1]
      ctx.fillStyle = j === 1 ? '#ff893d' : '#ffdd9e'
      ctx.fillRect(x + (a - x) * f, y + (b - y) * f, 2.9, 1.6)
    }
  }
}
function Motion({
  lines,
  view,
  o,
  area,
  motionOn,
}: Pick<MapProps, 'o' | 'view' | 'area' | 'motionOn'> & { lines: Path[] }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    let frame = 0,
      last = -1000
    const online = (id: string) =>
      o.units.some((u) => u.id === area + id && u.connected && u.p !== null && u.p > 0)
    const render = (ms: number) => {
      if (motionOn) frame = requestAnimationFrame(render)
      if (ms - last < 1000 / 42) return
      last = ms
      const t = motionOn ? ms * 0.001 : 0
      ctx.setTransform(1, 0, 0, 1, 180, 160)
      ctx.clearRect(-180, -160, 1560, 1040)
      if (view === 'scene') drawEnvironment(ctx, t, o.weather.wind, online('G2'), online('G3'))
      for (const path of lines) {
        if (path.open || path.flow == null || Math.abs(path.flow) < 0.01) continue
        const { a, b } = path
        const length = Math.hypot(b[0] - a[0], b[1] - a[1])
        const speed = 0.25 + Math.min(0.5, Math.abs(path.flow) / 400)
        const count = Math.floor(length / 61)
        for (let i = 0; i < count; i++) {
          const f = (i + ((t * speed) % 1)) / count
          const q = path.flow > 0 ? f : 1 - f
          if (view !== 'national' && (q < 0.13 || q > 0.85)) continue
          const [x, y] = at(path, q),
            [u, v] = at(path, q + 0.01)
          ctx.save()
          ctx.translate(x, y)
          ctx.rotate(Math.atan2(v - y, u - x) + (path.flow < 0 ? Math.PI : 0))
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
  }, [lines, o, area, view, motionOn])
  return <canvas className="mapMotion" ref={canvas} width="1560" height="1040" />
}
function NationalSurface({ points }: { points: Record<string, XY> }) {
  const tiles = useMemo(() => {
    const paths = Object.keys(points).map(() => ''),
      edges = paths.map(() => ''),
      all = Object.values(points)
    const nearest = (x: number, y: number) => {
      const dist = all.map(([a, b]) => Math.hypot(a - x, b - y))
      return dist.indexOf(Math.min(...dist))
    }
    const size = 9,
      h = size * Math.sqrt(3)
    for (let col = 0; col < 91; col++)
      for (let row = 0; row < 47; row++) {
        const x = col * size * 1.5,
          y = (row + (col % 2) * 0.5) * h
        if (
          Math.hypot((x - 586) / 577, (y - 378) / 329) +
            0.047 * Math.sin(x * 0.04 + y * 0.016) +
            0.064 * Math.cos(y * 0.05 - x * 0.014) >
          1
        )
          continue
        const i = nearest(x + 12 * Math.sin(y * 0.04), y + 10 * Math.cos(x * 0.04))
        let d = ''
        for (let k = 0; k < 6; k++) {
          const u = x + size * 0.96 * Math.cos((k * Math.PI) / 3),
            v = y + size * 0.96 * Math.sin((k * Math.PI) / 3)
          d += (k ? 'L' : 'M') + u.toFixed(1) + ' ' + v.toFixed(1)
        }
        paths[i] += d + 'Z'
        if (nearest(x + 14, y) !== i || nearest(x, y + h) !== i) edges[i] += d + 'Z'
      }
    return { paths, edges }
  }, [points])
  return (
    <svg className="worldSvg" viewBox="0 0 1200 720">
      {tiles.paths.map((d, i) => (
        <g key={i}>
          <path
            d={d}
            fill={['#163844', '#183149', '#123b47', '#1f3349', '#21444f', '#172f41', '#173e45', '#1e3951'][i]}
            stroke="#99dfff19"
            strokeWidth=".6"
          />
          <path d={tiles.edges[i]} fill="#67d6fd23" />
        </g>
      ))}
    </svg>
  )
}
export default function GridMap(props: MapProps) {
  const { o, view, setView, area, setArea, selected, select, open, filter, reset } = props
  const el = useRef<HTMLDivElement>(null),
    drag = useRef<{ x: number; y: number; u: number; v: number } | null>(null)
  const [dim, setDim] = useState([1000, 730]),
    [camera, setCam] = useState({ x: 0, y: 0, k: 1 })
  const [hover, setHover] = useState('')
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
  useEffect(home, [view, area, reset])
  const [width, height] = dim
  const scale = Math.max(0.26, Math.min(width / 1200, (height - 97) / 666)) * camera.k
  const scaleX = Math.max(scale, Math.min(scale * 1.16, (width / 1200) * camera.k))
  const pan = (x: number, y: number, k: number) => {
    const mx = width * (0.12 + (k - 1) * 0.54),
      my = height * (0.15 + (k - 1) * 0.56)
    setCam({ x: Math.min(mx, Math.max(-mx, x)), y: Math.min(my, Math.max(-my, y)), k })
  }
  const zoom = (delta: number, x = 0, y = 0) => {
    const k = Math.max(0.9, Math.min(3.6, camera.k * delta))
    pan(x + ((camera.x - x) * k) / camera.k, y + ((camera.y - y) * k) / camera.k, k)
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    const { x, y, u, v } = drag.current
    if (!dragging && Math.hypot(e.clientX - x, e.clientY - y) < 4) return
    setDrag(true)
    pan(u + e.clientX - x, v + e.clientY - y, camera.k)
  }
  const points = useMemo(() => stations(o, view), [view, o.id])
  const lines = useMemo(() => paths(o, view, area, selected, points), [o, view, area, selected, points])
  const scene = view === 'scene',
    national = view === 'national'
  const shown = lines.find((e) => e.id === hover)
  const key = splitId(selected.split(':')[0])
  const selection = busMap[key] ?? key
  const centered = selection === 'B4' || selection === 'B5' || selection === 'C45'
  const major = o.alarms.filter((a) => a.acked === null && a.level === 'critical')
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
      {scene && <div className="fillMap" style={{ backgroundImage: 'url(' + art + ')' }} />}
      <div
        className="mapViewport"
        onPointerDown={(e) => {
          if (e.button !== 0 || (e.target as Element).closest('button,[role=button]')) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, y: e.clientY, u: camera.x, v: camera.y }
        }}
        onPointerMove={move}
        onPointerUp={() => {
          drag.current = null
          setDrag(false)
        }}
        onPointerCancel={() => {
          drag.current = null
          setDrag(false)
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
                (height / 2 - 360 * scale + camera.y - 11) +
                'px,0) scale(' +
                scaleX +
                ',' +
                scale +
                ')',
              '--label-scale': Math.max(0.8, Math.min(1.65, 1 / Math.min(scale, 1.22))),
              '--label-x': Math.max(0.74, Math.min(1.58, 1 / Math.min(scaleX, 1.22))),
            } as CSSProperties
          }
        >
          {scene && <img draggable="false" src={art} className="mapArt" alt="云港沿海电网立体沙盘" />}
          {national && <NationalSurface points={points} />}
          {scene &&
            Object.entries(points).map(([id, [x, y]]) => {
              const zone = o.zones[area + id]
              const on = centered ? ['B4', 'B5'].includes(id) : selection === id
              if (id === 'B5') return null
              return (
                <div
                  key={id}
                  style={
                    {
                      left: id === 'B4' ? 595 : x,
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
              const main = l.open ? '9 8' : l.hvdc ? '14 4' : undefined
              return (
                <g
                  key={l.id}
                  className={'path ' + (hit ? 'hit' : '')}
                  fill="none"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  opacity={l.e && !allowed(splitId(l.e.from)) && !allowed(splitId(l.e.to)) ? 0.2 : 1}
                >
                  <path d={l.d} stroke="#03131d" strokeWidth={lineWidth(l) + 5} opacity=".77" />
                  {!l.open && (
                    <>
                      <path d={l.d} stroke={l.color} strokeWidth={hit ? 22 : 14} opacity=".15" />
                      <path d={l.d} stroke={l.color} strokeWidth={hit ? 13 : 7} opacity=".23" />
                    </>
                  )}
                  <path d={l.d} stroke={l.color} strokeWidth={lineWidth(l)} strokeDasharray={main} />
                  {!l.open && <path d={l.d} stroke="#edffff" strokeWidth=".82" opacity=".79" />}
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
          <Motion {...props} lines={lines} />
          {lines.map((l) => {
            if (!filter.flows && !l.selected && !l.open && !l.e?.unavailable) return null
            const [x, y] = at(l, tagAt(l.id))
            return (
              <button
                key={l.id}
                style={{ left: x, top: y, '--wire': l.color } as CSSProperties}
                className={
                  'wireTag ' +
                  (l.open ? 'open ' : '') +
                  (l.selected ? 'chosen ' : '') +
                  (l.e?.unavailable || (l.e?.loading ?? 0) > 100 ? 'danger' : '')
                }
                onClick={() => select(l.id)}
                onMouseEnter={() => setHover(l.id)}
                onMouseLeave={() => setHover('')}
              >
                {l.open ? (
                  <>
                    <Unplug size={12} />
                    {l.e?.unavailable || !l.e ? '退出' : '断开'}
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
                const chosen = selected === e.id
                return (
                  <div key={i} className={'province ' + (chosen ? 'chosen' : '')} style={{ left: x, top: y }}>
                    <button onClick={() => select(e.id)}>
                      <b>{a.name}省</b>
                      <small>
                        {e.p == null
                          ? '交换未知'
                          : (e.p > 0 ? '受入 ' : '送出 ') + num(Math.abs(e.p), 0) + ' MW'}
                      </small>
                    </button>
                    <button
                      aria-label={'进入' + a.name + '省调'}
                      onClick={() => {
                        setArea(i ? a.id + '-' : '')
                        setView('scene')
                        select((i ? a.id + '-' : '') + 'G2')
                      }}
                    >
                      <ArrowUpRight size={15} />
                    </button>
                  </div>
                )
              })
            : Object.entries(points).map(([id, [x, y]]) => {
                if (scene && id === 'B5') return null
                const bid = area + id,
                  asset = area + (genMap[id] ?? id),
                  b = o.network.buses.find((b) => b.id === bid)
                if (!b) return null
                const u = o.units.find((u) => u.id === asset),
                  z = o.zones[bid]
                const center = scene && id === 'B4',
                  on = center ? centered : selection === id
                const alarm = o.alarms.some((a) => a.target === bid || a.target === asset)
                const icon = nodeIcon[id],
                  Icon = alarm ? TriangleAlert : (icon ?? RadioTower)
                const value = !scene
                  ? b.missing
                    ? '缺测'
                    : b.vm == null
                      ? '—'
                      : num(b.vm, 3) + ' pu'
                  : u
                    ? num(u.p, 0) + ' MW'
                    : id === 'B9' && !area
                      ? num(o.summary.external, 0) + ' MW'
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
                const text = center ? '云港枢纽' : b.name.split(' · ').at(-1)
                return (
                  <button
                    key={id}
                    className={
                      'mapNode ' +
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
                    aria-label={b.name + ' 设备详情'}
                    onClick={() => select(asset)}
                  >
                    <span className="nodeTarget" />
                    <i className="pin" />
                    <span className="nodeBox">
                      <span className="typeBox">
                        <Icon size={16} strokeWidth={2.2} />
                      </span>
                      <b>{text}</b>
                      <span className="nodeValue">{invalid || value}</span>
                    </span>
                  </button>
                )
              })}
          {scene && (
            <button
              className={'tieChip ' + (key === 'C45' ? 'chosen' : '')}
              aria-label="云港母联开关"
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
            <div className="wireTooltip" style={{ left: at(shown, 0.5)[0], top: at(shown, 0.5)[1] - 24 }}>
              <strong>{shown.e?.name ?? shown.id}</strong> {shown.e ? lineStatus(shown.e) : '直流计划'} ·{' '}
              {num(shown.e?.loading)}%
            </div>
          )}
        </div>
      </div>
      <div className="mapShade" />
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
        <div className="mapModes">
          {o.areas.length > 0 && (
            <button className={national ? 'selected' : ''} onClick={() => setView('national')}>
              <Earth />
              国调
            </button>
          )}
          <button className={scene ? 'selected' : ''} onClick={() => setView('scene')}>
            <MapIcon />
            {o.areas.length ? '省调' : '沙盘'}
          </button>
          <button className={view === 'wiring' ? 'selected' : ''} onClick={() => setView('wiring')}>
            <Workflow />
            单线图
          </button>
        </div>
        {o.areas.length > 0 && !national && (
          <button className="areaChip" onClick={() => setView('national')}>
            {o.areas[area ? Number(area[1]) : 0].name}省<ChevronDown size={13} />
          </button>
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
          <CloudSun />
          {num(o.weather.temp)}°C <Wind />
          {num(o.weather.wind)} m/s
        </div>
      </div>
      {major.length > 0 && (
        <button className="incident" onClick={() => select(major[0].target)}>
          <TriangleAlert size={16} />
          {major[0].text}
          <ChevronsRight size={16} />
        </button>
      )}
    </div>
  )
}
