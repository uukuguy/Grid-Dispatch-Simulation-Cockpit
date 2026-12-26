import { useLocale } from './i18n/locale'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import {
  Scan,
  Layers3,
  Search,
  ZoomIn,
  ZoomOut,
  LocateFixed,
  ArrowUpRight,
  RefreshCw,
  TriangleAlert,
} from 'lucide-react'
import { type Atlas, openAtlas, HEADER, STRIDE } from '../../engine/atlas'
import { positionAtlas, type Point } from './atlasLayout'
import {
  identify,
  home,
  frame,
  fitAsset,
  feederAt,
  fitRegion,
  constrain,
  paint,
  pick,
  drawFlows,
  spectrum,
  type Screen,
  type Graph,
  type FieldLayer,
  type Camera,
} from './atlasDraw'
import type { MapProps } from './Map'
import { IconButton, num } from './ui'
import { call } from './client'
import { Modes } from './MapModes'
import './atlas.css'

function Caption({ g, i, p }: { g: Graph; i: number; p: Float32Array }) {
  const { buses, links } = g.table,
    k = HEADER + i * STRIDE
  const mask = p[k + 2],
    v = p[k],
    a = p[k + 1]
  const feed = feederAt(g, i)
  const parent = feed && <small>上级接入 · {buses[feed.root][1]}</small>
  if (i < buses.length) {
    const [id, label, kv] = buses[i]
    return (
      <>
        <strong>{label}</strong>
        <small>
          {id} · {kv} kV
        </small>
        {parent}
        <span>
          {mask & 4
            ? '量测缺失'
            : (mask & 3) === 0
              ? '母线失电'
              : (mask & 3) === 2
                ? '孤岛待核'
                : Number.isFinite(v)
                  ? num(v, 4) + ' pu · ' + num(a, 2) + '°'
                  : '电压未知'}
        </span>
      </>
    )
  }
  const [id, label, from, to, kind] = links[i - buses.length]
  const state =
    mask & 4
      ? '故障退出'
      : !(mask & 3)
        ? '分闸'
        : (mask & 3) !== 3
          ? '单端断开'
          : (p[HEADER + from * STRIDE + 2] & 3) === 0 || (p[HEADER + to * STRIDE + 2] & 3) === 0
            ? '失电'
            : kind === 'coupler'
              ? '合位'
              : !Number.isFinite(v)
                ? '潮流未知'
                : num(v, 2) + ' MW · ' + num(a) + '%'
  return (
    <>
      <strong>{label}</strong>
      <small>
        {id} · {buses[from][0]} → {buses[to][0]}
      </small>
      {parent}
      <span>{state}</span>
    </>
  )
}
export function FullNetwork(props: MapProps) {
  const { o, reset, selected, select, filter, setFilter, motionOn, open, showProvince, setArea } = props
  const [graph, setGraph] = useState<Graph>(),
    [data, update] = useState<Float32Array>(),
    [error, fail] = useState(''),
    [retry, reload] = useState(0)
  const [counts, setCounts] = useState([0, 0]),
    [layer, setLayer] = useState<FieldLayer>(props.lens?.layer ?? 'voltage')
  const [viewport, resize] = useState(0),
    [camera, settle] = useState<Camera>(props.lens?.view === 'all' ? props.lens.camera : home)
  useEffect(
    () => props.remember?.({ view: 'all', area: props.area, camera, layer }),
    [camera, layer, props.area, props.remember]
  )
  const [hover, tip] = useState<{ index: number; x: number; y: number }>()
  const wrapper = useRef<HTMLDivElement>(null),
    base = useRef<HTMLCanvasElement>(null),
    flow = useRef<HTMLCanvasElement>(null)
  const screen = useRef<Screen | null>(null),
    flowTime = useRef(800),
    next = useRef(camera)
  const gesture = useRef<{ x: number; y: number; d: number; camera: Camera } | undefined>(undefined),
    moved = useRef(false)
  const fingers = useRef(new Map<number, Point>()),
    zoomTimer = useRef<number>(0)
  const target = o.units.find((u) => u.id === selected)?.bus ?? selected
  const sel = graph?.geo.ids.get(target) ?? -1
  const feed = graph && feederAt(graph, sel)
  const active = graph && data && data[1] === o.version && data[2] === o.meterVersion ? data : undefined
  const language = useLocale()
  const power = useMemo(() => {
    const totals: Record<number, number> = {}
    for (const b of graph?.table.buses ?? []) totals[b[2]] = (totals[b[2]] ?? 0) + 1
    return Object.entries(totals).reverse()
  }, [graph])
  useEffect(() => {
    let here = true
    fail('')
    void call<Atlas>('topology', o.id)
      .then((table) => {
        if (!here) return
        const geo = positionAtlas(table, o.areas)
        setGraph({ table, geo })
      })
      .catch((e) => {
        if (here) fail(e.message)
      })
    return () => {
      here = false
    }
  }, [o.id, retry])
  useEffect(() => {
    if (!graph) return
    let here = true
    fail('')
    void call<ArrayBuffer>('field', o.id, { v: o.version })
      .then((b) => {
        if (here) update(openAtlas(b, graph.table, o.version, o.meterVersion))
      })
      .catch((e) => {
        if (here) fail(e.message)
      })
    return () => {
      here = false
    }
  }, [o.id, graph, o.version, o.meterVersion, retry])
  useLayoutEffect(() => {
    const ro = new ResizeObserver(() => resize((i) => i + 1))
    ro.observe(wrapper.current!)
    return () => {
      ro.disconnect()
      window.clearTimeout(zoomTimer.current)
    }
  }, [])
  const fit = (to: Camera) => {
    window.clearTimeout(zoomTimer.current)
    next.current = to
    settle({ ...to })
    tip(undefined)
  }
  const lastReset = useRef(reset)
  useEffect(() => {
    if (!graph) return
    if (lastReset.current !== reset) {
      lastReset.current = reset
      fit(sel >= 0 ? fitAsset(graph, sel) : home)
    }
  }, [reset, graph])
  useLayoutEffect(() => {
    const canvas = base.current!,
      arrows = flow.current!
    if (!graph || !canvas.clientWidth || !canvas.clientHeight) return
    // Draw only version-matched telemetry. During synchronization the preceding
    // drawing is veiled and inert; it is never re-labelled with a new timestamp.
    if (!active && screen.current && camera === screen.current.camera) return
    const s = paint(
      canvas,
      graph,
      active,
      o,
      filter,
      layer,
      camera,
      sel,
      o.areas.findIndex((a) => a.id === o.authority?.lead)
    )
    screen.current = s
    setCounts([s.visible.length, s.edges.length])
    if (arrows.width !== canvas.width) arrows.width = canvas.width
    if (arrows.height !== canvas.height) arrows.height = canvas.height
    drawFlows(arrows, s, flowTime.current)
    if (next.current.k === camera.k && next.current.x === camera.x && next.current.y === camera.y) {
      canvas.style.transform = ''
      arrows.style.transform = ''
    }
  }, [graph, camera, active, sel, viewport, language, layer, filter])
  // Opening a panel pauses only the arrow clock. Keep the last rendered
  // topology and the exact phase instead of rebuilding both canvases.
  useLayoutEffect(() => {
    const s = screen.current
    if (!motionOn || !active || !s?.flows.length) return
    const arrows = flow.current!
    let loop = 0,
      last = performance.now()
    const tick = (t: number) => {
      if (t - last >= 32) {
        flowTime.current += Math.min(80, t - last)
        drawFlows(arrows, s, flowTime.current)
        last = t
      }
      loop = requestAnimationFrame(tick)
    }
    loop = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(loop)
  }, [graph, camera, active, sel, viewport, language, layer, filter, motionOn])
  // Reproject the cached drawing during a gesture. Rebuild the vector layer
  // from network coordinates once the gesture settles, at device resolution.
  const preview = (to: Camera) => {
    next.current = to
    const el = wrapper.current!,
      w = el.clientWidth,
      h = el.clientHeight
    const a = frame(screen.current?.camera ?? camera, w, h),
      b = frame(to, w, h),
      r = b.k / a.k
    const transform = 'translate3d(' + (b.x - a.x * r) + 'px,' + (b.y - a.y * r) + 'px,0) scale(' + r + ')'
    base.current!.style.transform = flow.current!.style.transform = transform
    tip(undefined)
    window.clearTimeout(zoomTimer.current)
    zoomTimer.current = window.setTimeout(() => fit(to), 95)
  }
  function zoom(factor: number, x = 0, y = 0, smooth = false) {
    const a = next.current,
      el = wrapper.current!
    const k = Math.max(1, Math.min(240, a.k * factor))
    const ratio = (1 - a.k / k) / frame(a, el.clientWidth, el.clientHeight).k
    const b = constrain(a.x + x * ratio, a.y + y * ratio, k)
    if (smooth) preview(b)
    else fit(b)
  }
  function pinch() {
    const [a, b] = [...fingers.current.values()]
    if (!a) return undefined
    const r = wrapper.current!.getBoundingClientRect()
    return {
      x: (b ? (a[0] + b[0]) / 2 : a[0]) - r.left - r.width / 2,
      y: (b ? (a[1] + b[1]) / 2 : a[1]) - r.top - r.height / 2,
      d: b ? Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])) : 0,
      camera: next.current,
    }
  }
  function hit(e: PointerEvent<HTMLDivElement>, touch = false) {
    const r = wrapper.current!.getBoundingClientRect()
    const x = e.clientX - r.left,
      y = e.clientY - r.top
    const index = active && screen.current && graph ? pick(graph, screen.current, x, y, touch ? 14 : 8) : -1
    return { x, y, index }
  }
  function drag(e: PointerEvent<HTMLDivElement>) {
    if (!fingers.current.has(e.pointerId)) {
      if (e.pointerType === 'mouse') {
        const mark = hit(e)
        tip(mark.index >= 0 ? mark : undefined)
      }
      return
    }
    fingers.current.set(e.pointerId, [e.clientX, e.clientY])
    const start = gesture.current!,
      p = pinch()!
    if (!moved.current && Math.hypot(p.x - start.x, p.y - start.y) < 4 && !start.d) return
    moved.current = true
    const el = wrapper.current!,
      a = start.camera,
      k = Math.min(240, Math.max(1, start.d ? (a.k * p.d) / start.d : a.k))
    const factor = frame(a, el.clientWidth, el.clientHeight).k
    preview(
      constrain(a.x + (start.x - (p.x * a.k) / k) / factor, a.y + (start.y - (p.y * a.k) / k) / factor, k)
    )
  }
  function release(e: PointerEvent<HTMLDivElement>) {
    if (!fingers.current.delete(e.pointerId)) return
    gesture.current = pinch()
    if (fingers.current.size) return
    if (moved.current) {
      fit(next.current)
      return
    }
    if (e.type === 'pointercancel' || !graph) return
    const { index } = hit(e, e.pointerType !== 'mouse')
    if (index >= 0) select(identify(graph, index)[0], false)
  }
  const currentArea =
    sel < 0 || !graph || /^(D\d|X\d)/.test(selected)
      ? undefined
      : o.areas[
          graph.geo.owner[
            sel < graph.table.buses.length ? sel : graph.table.links[sel - graph.table.buses.length][2]
          ]
        ]
  const major = o.alarms.find((a) => a.acked === null && a.level === 'critical')
  const province = o.areas.find((a) => a.name === filter.region) ?? currentArea
  const regionIndex = o.areas.findIndex((a) => a.name === filter.region)
  const chooseRegion = (name: string) => {
    const i = o.areas.findIndex((a) => a.name === name)
    setFilter({ ...filter, region: name, kv: '' })
    if (i >= 0) {
      setArea(i ? 'A' + i + '-' : '')
      select('TU' + i, false)
    } else fit(home)
  }
  // A region can also be picked from the layers dialog.
  useEffect(() => {
    if (regionIndex < 0 || !graph || !wrapper.current) return
    const el = wrapper.current
    fit(fitRegion(graph, regionIndex, el.clientWidth, el.clientHeight))
  }, [regionIndex, graph])
  const clearView = () => {
    setFilter({ ...filter, region: '', kv: '' })
    fit(home)
  }
  const full = !filter.region && !filter.kv && camera.k === 1
  return (
    <div className={'map all ' + (active ? '' : 'syncing')}>
      <div className="atlasBar">
        <b>{full ? '全网' : '视野内'}</b>
        <span>
          <strong>{num(counts[0], 0)}</strong> 母线
        </span>
        <span>
          <strong>{num(counts[1], 0)}</strong> 支路
        </span>
        <span className="atlasVersion">{active ? '量测 v' + o.meterVersion : '正在同步'}</span>
        {major && (
          <button className="gridAlert" onClick={() => select(major.target)}>
            <TriangleAlert size={14} />
            {major.text}
          </button>
        )}
        <div className="atlasPalette">
          {(['voltage', 'loading', 'pu'] as const).map((k, i) => (
            <button key={k} aria-pressed={layer === k} onClick={() => setLayer(k)}>
              {['电压等级', '负载率', '电压值'][i]}
            </button>
          ))}
        </div>
      </div>
      <div
        ref={wrapper}
        className="atlasArea"
        tabIndex={0}
        aria-label="全网拓扑，滚轮缩放，拖动平移，双击放大，方向键移动"
        onPointerDown={(e) => {
          if (e.button !== 0) return
          if (!fingers.current.size) moved.current = false
          else moved.current = true
          e.currentTarget.setPointerCapture(e.pointerId)
          fingers.current.set(e.pointerId, [e.clientX, e.clientY])
          gesture.current = pinch()
        }}
        onPointerMove={drag}
        onPointerUp={release}
        onPointerCancel={release}
        onPointerLeave={() => tip(undefined)}
        onKeyDown={(e) => {
          const a = next.current
          if (e.key === 'Home') clearView()
          if (e.key === '+' || e.key === '=') zoom(1.65)
          if (e.key === '-') zoom(0.62)
          const d = (
            { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] } as Record<
              string,
              Point
            >
          )[e.key]
          if (d) {
            e.preventDefault()
            fit(constrain(a.x + (160 * d[0]) / a.k, a.y + (110 * d[1]) / a.k, a.k))
          }
        }}
        onWheel={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          zoom(
            Math.exp(Math.sign(-e.deltaY) * 0.28),
            e.clientX - r.left - r.width / 2,
            e.clientY - r.top - r.height / 2,
            true
          )
        }}
        onDoubleClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          zoom(2.7, e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2)
        }}
      >
        <canvas ref={base} aria-label="全部母线与支路" className="networkCanvas" />
        <canvas ref={flow} aria-hidden="true" />
        {hover && graph && active && (
          <div
            className="atlasTip"
            style={{
              left: Math.min(hover.x + 14, wrapper.current!.clientWidth - 232),
              top: Math.max(0, hover.y - 89),
            }}
          >
            <Caption g={graph} p={active} i={hover.index} />
          </div>
        )}
      </div>
      {!active && (
        <div className="atlasWait" role="status" aria-busy={!error}>
          {error ? (
            <button onClick={() => reload((n) => n + 1)}>
              <RefreshCw size={14} />
              {error} · 重试
            </button>
          ) : graph ? (
            '正在同步全网量测'
          ) : (
            '正在铺设 ' + num(o.profile.buses, 0) + ' 条母线'
          )}
        </div>
      )}
      <div className="mapTools">
        <IconButton title="搜索设备 ( / )" onClick={() => open('search')}>
          <Search />
        </IconButton>
        <IconButton title="图层与筛选" onClick={() => open('layers')} active={!!(filter.kv || filter.region)}>
          <Layers3 />
        </IconButton>
        <hr />
        <IconButton title="放大" onClick={() => zoom(1.8)}>
          <ZoomIn />
        </IconButton>
        <IconButton title="缩小" onClick={() => zoom(1 / 1.8)}>
          <ZoomOut />
        </IconButton>
        <IconButton
          title={feed ? '定位馈线及上级接入' : '定位当前设备'}
          onClick={() => {
            if (!graph || sel < 0) return
            if (feed && filter.kv) setFilter({ ...filter, kv: '' })
            fit(fitAsset(graph, sel))
          }}
        >
          <LocateFixed />
        </IconButton>
        <IconButton title="复位视角" onClick={clearView}>
          <Scan />
        </IconButton>
        <small>{num(camera.k, camera.k >= 10 ? 0 : 1)}×</small>
      </div>
      <div className="atlasFocus">
        {o.areas.length > 0 && graph && (
          <select aria-label="按区聚焦" value={filter.region} onChange={(e) => chooseRegion(e.target.value)}>
            <option value="">{language === 'en' ? 'Focus' : '按区聚焦'}</option>
            {o.areas.map((a, i) => (
              <option key={a.id} value={a.name}>
                {a.name} · {num(graph.geo.size[i], 0)} 母线
              </option>
            ))}
          </select>
        )}
        <button
          aria-pressed={filter.kv === 'core'}
          title="只看枢纽及骨干站，隐藏下级馈线"
          onClick={() => setFilter({ ...filter, kv: filter.kv === 'core' ? '' : 'core' })}
        >
          {language === 'en' ? 'Core' : '仅骨干'}
        </button>
      </div>
      {province && (
        <button className="atlasDrill" onClick={() => showProvince(o.areas.indexOf(province))}>
          查看{province.name}电网 <ArrowUpRight />
        </button>
      )}
      <div className="mapBottom">
        <Modes {...props} />
        <div className="voltageKey">
          {layer === 'voltage'
            ? power.map(([key, count]) => (
                <button
                  key={key}
                  title={num(count, 0) + ' 条母线 · 点击筛选'}
                  aria-pressed={filter.kv === key}
                  onClick={() => setFilter({ ...filter, kv: key === filter.kv ? '' : key })}
                >
                  <i style={{ background: spectrum[+key] }} />
                  {key} kV <small>{num(count, 0)}</small>
                </button>
              ))
            : (layer === 'loading'
                ? [
                    ['#439ade', '≤55%'],
                    ['#38deb2', '55–80%'],
                    ['#ffd76b', '80–100%'],
                    ['#ff655d', '越限'],
                  ]
                : [
                    ['#ffd76b', '偏低'],
                    ['#57fec1', '0.98–1.02'],
                    ['#8caaff', '偏高'],
                    ['#ff655d', '越限'],
                  ]
              ).map(([color, label]) => (
                <span key={label}>
                  <i style={{ background: color }} />
                  {label}
                </span>
              ))}
          {(filter.kv || filter.region) && (
            <button className="mint" onClick={clearView}>
              全部
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
