import { HEADER, STRIDE, type Atlas } from '../../engine/atlas'
import { HEIGHT, WIDTH, type Geometry, type Point } from './atlasLayout'
import type { Live } from '../../engine/runtime'

export type Camera = { x: number; y: number; k: number }
export const home: Camera = { x: WIDTH / 2, y: HEIGHT / 2, k: 1 }
export function frame(camera: Camera, w: number, h: number) {
  const k = Math.min(w / WIDTH, h / HEIGHT) * camera.k
  return { x: w * 0.5 - camera.x * k, y: h * 0.5 - camera.y * k, k }
}
export function constrain(x: number, y: number, k: number) {
  const z = Math.max(1, Math.min(240, k)),
    margin = 0.48 / z
  return {
    x: Math.min(WIDTH * (1 - margin), Math.max(WIDTH * margin, x)),
    y: Math.min(HEIGHT * (1 - margin), Math.max(HEIGHT * margin, y)),
    k: z,
  }
}
export const spectrum: Record<number, string> = {
  35: '#56adff',
  110: '#4ed9f3',
  220: '#62e6b6',
  500: '#ffd575',
  800: '#ff92c9',
  1000: '#ff945f',
}
export type FieldLayer = 'voltage' | 'loading' | 'pu'
export type Graph = { table: Atlas; geo: Geometry }
type Filter = { region: string; kv: string; flows: boolean; labels: boolean }
export function identify(g: Graph, index: number) {
  const n = g.table.buses.length
  return index < n ? g.table.buses[index] : g.table.links[index - n]
}
export function pointFor(g: Graph, index: number): Point {
  const n = g.table.buses.length
  if (index < n) return g.geo.points[index]
  const l = g.table.links[index - n],
    a = g.geo.points[l[2]],
    b = g.geo.points[l[3]]
  return [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5]
}
export function fitAsset(g: Graph, index: number) {
  const n = g.table.buses.length
  let k = n > 20000 ? 55 : n > 3000 ? 24 : 10
  const [x, y] = pointFor(g, index)
  if (index < n && g.table.buses[index][3] === 0)
    k = g.geo.hubs.includes(index) ? 2.75 : g.geo.hubs.length ? 6 : 2.5
  else if (index >= n) {
    const l = g.table.links[index - n],
      a = g.geo.points[l[2]],
      b = g.geo.points[l[3]]
    k = Math.min(k, (0.5 * WIDTH) / Math.abs(a[0] - b[0]), (0.52 * HEIGHT) / Math.abs(a[1] - b[1]))
  }
  return constrain(x, y, Math.max(k, 1.2))
}
// Fit the entire province and its gateway, using the actual bus coordinates rather
// than the aspect ratio of the bounding polygon. Also works in portrait mode.
export function fitRegion(g: Graph, index: number, w: number, h: number) {
  if (index < 0 || !g.geo.regions[index] || !w || !h) return home
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity
  for (let i = 0; i < g.geo.points.length; i++) {
    if (g.geo.owner[i] !== index) continue
    const [x, y] = g.geo.points[i]
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  if (!Number.isFinite(left)) return home
  const k =
    (0.9 * Math.min(w / Math.max(1, right - left), h / Math.max(1, bottom - top))) / frame(home, w, h).k
  return constrain((left + right) / 2, (top + bottom) / 2, k)
}
type Motion = [x1: number, y1: number, x2: number, y2: number, reverse: boolean, shade: string]
export type Screen = {
  x: Float32Array
  y: Float32Array
  visible: number[]
  edges: number[]
  flows: Motion[]
  camera: Camera
}
const ink = '#061622',
  danger = '#ff655d',
  warning = '#ffd76b',
  cold = '#728497',
  dim = '#52647a'
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(x, b))
function inside(x: number, y: number, w: number, h: number) {
  return x >= 0 && x < w && y >= 0 && y < h
}
function paintPolygon(
  ctx: CanvasRenderingContext2D,
  p: Point[],
  c: Camera,
  fill: string,
  border: string,
  width: number
) {
  ctx.beginPath()
  for (const [x, y] of p) ctx.lineTo(c.x + c.k * x, c.y + c.k * y)
  ctx.closePath()
  if (fill) {
    ctx.fillStyle = fill
    ctx.fill()
  }
  ctx.lineWidth = width
  ctx.strokeStyle = border
  ctx.stroke()
}
export function paint(
  canvas: HTMLCanvasElement,
  graph: Graph,
  field: Float32Array | undefined,
  o: Live,
  filter: Filter,
  layer: FieldLayer,
  camera: Camera,
  sel: number,
  focus: number
) {
  const { table: g, geo } = graph,
    n = g.buses.length
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  const ratio = Math.min(2.5, Math.max(window.devicePixelRatio, n >= 30000 && camera.k < 3 ? 1.65 : 1))
  const c = frame(camera, w, h)
  const destW = Math.max(1, Math.round(w * ratio)),
    destH = Math.max(1, Math.round(h * ratio))
  if (canvas.width !== destW || canvas.height !== destH) {
    canvas.width = destW
    canvas.height = destH
  }
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, w, h)
  const x = new Float32Array(n),
    y = new Float32Array(n),
    visible: number[] = [],
    edges: number[] = [],
    flows: Motion[] = []
  const density = c.k * Math.sqrt((WIDTH * HEIGHT) / n)
  const dense = geo.hubs.length > 0 && !filter.kv && !filter.region && density < 7
  const dot = clamp(density * 0.142, dense ? 0.7 : 0.83, 3.4),
    detail = density > 12
  const owner = new Map(o.network.buses.map((b) => [b.id, b.region]))
  const permit = new Uint8Array(n)
  const shape = geo.regions
  for (let a = 0; a < shape.length; a++)
    paintPolygon(
      ctx,
      shape[a],
      c,
      a === focus ? '#32898528' : a % 2 ? '#0a2d414a' : '#15435038',
      '#7acde859',
      1.2
    )
  if (!geo.hubs.length || camera.k > 1.3) {
    ctx.setLineDash([2, 4])
    for (const z of geo.zones) paintPolygon(ctx, z.polygon, c, '', '#5095b742', 0.85)
    ctx.setLineDash([])
  }
  const kv = Number(filter.kv)
  const zones = Array.from(g.groups, (group) => owner.get(g.buses[group[1]]?.[0]))
  for (let i = 0; i < n; i++) {
    const bus = g.buses[i],
      p = geo.points[i]
    x[i] = c.x + c.k * p[0]
    y[i] = c.y + c.k * p[1]
    if (
      (filter.kv === 'core' && bus[3] !== 0) ||
      (kv && kv !== bus[2]) ||
      (filter.region && filter.region !== (bus[3] ? zones[bus[3]] : owner.get(bus[0])))
    )
      continue
    permit[i] = 1
    if (inside(x[i], y[i], w, h)) visible.push(i)
  }
  const batches = new Map<
    string,
    { thickness: number; opacity: number; color: string; dash: boolean; rank: number; segments: number[] }
  >()
  const markers: [number, number, string, string][] = []
  const warn = (a: number, b: number, s: string, color: string) => {
    if (markers.length < 100 && inside(a, b, w, h)) markers.push([a, b, s, color])
  }
  for (let i = 0; i < g.links.length; i++) {
    const l = g.links[i],
      a = l[2],
      b = l[3],
      u = x[a],
      v = y[a],
      z = x[b],
      t = y[b]
    if (
      !permit[a] ||
      !permit[b] ||
      Math.max(u, z) < 0 ||
      Math.min(u, z) > w ||
      Math.max(v, t) < 0 ||
      Math.min(v, t) > h
    )
      continue
    // Reject lines whose bounding box meets the viewport but the segment does not.
    if (!inside(u, v, w, h) && !inside(z, t, w, h)) {
      const dx = z - u,
        dy = t - v
      const t0 = dx ? -u / dx : -Infinity,
        t1 = dx ? (w - u) / dx : Infinity,
        t2 = dy ? -v / dy : -Infinity,
        t3 = dy ? (h - v) / dy : Infinity
      if (Math.max(0, Math.min(t0, t1), Math.min(t2, t3)) > Math.min(1, Math.max(t0, t1), Math.max(t2, t3)))
        continue
    }
    edges.push(i)
    const k = HEADER + STRIDE * (n + i),
      mask = field?.[k + 2],
      p = field?.[k] ?? NaN,
      percent = field?.[k + 1] ?? NaN
    const dc = l[4] === 'dc',
      core = !l[5],
      tf = l[4] === 'transformer',
      tie = dc || g.buses[a][2] === 1000
    const value = dc ? 800 : tf ? g.buses[b][2] : g.buses[a][2]
    const selected = n + i === sel,
      onBus = sel === a || sel === b
    const out = mask !== undefined && !!(mask & 4),
      open = mask !== undefined && (mask & 3) !== 3,
      unknown = !field || (!Number.isFinite(percent) && l[4] !== 'coupler' && !open)
    const over = percent > o.limits.thermal,
      critical = out || over
    const color = critical
      ? danger
      : open
        ? cold
        : unknown
          ? dim
          : layer === 'loading'
            ? percent > 80
              ? warning
              : percent > 55
                ? '#38deb2'
                : '#439ade'
            : (spectrum[value] ?? '#69d3e4')
    const width = tie
      ? 2.45
      : core
        ? geo.hubs.length && camera.k < 2
          ? 1.3
          : 2.05
        : tf
          ? 0.72
          : detail
            ? 1.25
            : 0.7
    const thickness = selected ? Math.max(3, width * 1.6) : onBus || critical ? Math.max(width, 2.3) : width
    const opacity =
      selected || onBus || critical
        ? 1
        : core
          ? 0.92
          : tf
            ? dense
              ? 0.13
              : 0.26
            : detail
              ? 0.73
              : dense
                ? 0.34
                : 0.52
    const rank = selected ? 6 : critical || onBus ? 5 : tie ? 4 : core ? 3 : tf ? 1 : 2
    const key = rank + ':' + color + ':' + thickness + ':' + opacity + (open ? 'd' : '')
    let batch = batches.get(key)
    if (!batch) batches.set(key, (batch = { rank, color, opacity, thickness, dash: open, segments: [] }))
    batch.segments.push(i)
    if (critical || (open && (detail || (core && (!geo.hubs.length || camera.k > 1.8)))))
      warn((u + z) / 2, (v + t) / 2, out ? '×' : over ? '!' : '∕', color)
    if (
      !open &&
      filter.flows &&
      Math.abs(p) > 0.0001 &&
      flows.length < 400 &&
      ((core && (!dense || tie)) || onBus || selected || detail) &&
      (u - z) ** 2 + (v - t) ** 2 > 850
    )
      flows.push([u, v, z, t, p < 0, color])
  }
  function stroke(segments: number[], width: number, color: string, alpha: number) {
    ctx.strokeStyle = color
    ctx.globalAlpha = alpha
    ctx.lineWidth = width
    ctx.beginPath()
    for (let z = 0; z < segments.length; z++) {
      const l = g.links[segments[z]]
      ctx.moveTo(x[l[2]], y[l[2]])
      ctx.lineTo(x[l[3]], y[l[3]])
      if (z % 2500 === 2499) {
        ctx.stroke()
        ctx.beginPath()
      }
    }
    ctx.stroke()
  }
  for (const b of [...batches.values()].sort((a, b) => a.rank - b.rank)) {
    if (b.dash) ctx.setLineDash([5, 4])
    if (b.rank >= 3) {
      stroke(b.segments, b.thickness + 2.25, b.rank === 6 ? '#f1ffff' : ink, b.rank === 6 ? 0.88 : 0.7)
      if (b.rank > 3) stroke(b.segments, b.thickness + 7, b.color, 0.13)
    }
    stroke(b.segments, b.thickness, b.color, b.opacity)
    if (b.dash) ctx.setLineDash([])
  }
  ctx.globalAlpha = 1
  const drawn = [...visible].reverse()
  const labels: [number, number, string, string, number][] = []
  for (const i of drawn) {
    const bus = g.buses[i],
      core = bus[3] === 0,
      hub = bus[2] === 1000
    const k = HEADER + STRIDE * i,
      V = field?.[k] ?? NaN,
      mask = field?.[k + 2]
    const dead = mask !== undefined && (mask & 3) === 0,
      unknown = !Number.isFinite(V)
    const bad = V > o.limits.vmax || V < o.limits.vmin
    const color = dead
      ? '#80919f'
      : unknown
        ? '#ae91c8'
        : bad
          ? danger
          : layer === 'pu'
            ? V < 0.98
              ? '#ffcb65'
              : V > 1.02
                ? '#8caaff'
                : '#57fec1'
            : (spectrum[bus[2]] ?? '#a9e7ff')
    const u = x[i],
      v = y[i],
      r = hub ? 6 : core ? (geo.hubs.length && camera.k < 2 ? 3.3 : 5.3) : dot
    ctx.globalAlpha = dense && !core && !bad && !dead && !unknown && sel !== i ? 0.66 : 1
    ctx.fillStyle = color
    if (!core && !detail) ctx.fillRect(u - r, v - r, 2 * r, 2 * r)
    else {
      ctx.strokeStyle = ink
      ctx.lineWidth = 1.25
      ctx.beginPath()
      ctx.arc(u, v, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      if (core) {
        ctx.lineWidth = 1
        ctx.strokeStyle = color
        ctx.beginPath()
        ctx.arc(u, v, r + 1.5, 0, Math.PI * 2)
        ctx.stroke()
      }
      if (dead || unknown || bad) warn(u, v - 11, dead ? '断' : unknown ? '?' : '!', bad ? danger : color)
    }
    if (sel === i) {
      ctx.strokeStyle = '#f7ffff'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(u, v, Math.max(9, r + 5), 0, Math.PI * 2)
      ctx.stroke()
    }
    if (
      filter.labels &&
      (sel === i || hub || (core && (!geo.hubs.length || camera.k >= 2.8)) || density > 42)
    ) {
      const name = hub ? o.areas[geo.owner[i]].name + '省' : core ? bus[1].split(' · ').at(-1)! : bus[0]
      labels.push([u, v, name, color, sel === i ? 4 : hub ? 3 : core ? 2 : 1])
    }
  }
  ctx.globalAlpha = 1
  const occupied: number[][] = []
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  for (const [u, v, text, color, weight] of labels.sort((a, b) => b[4] - a[4])) {
    const font = weight >= 3 ? 13 : weight >= 2 ? 12 : 10
    ctx.font = '600 ' + font + 'px "Barlow",sans-serif'
    const tw = ctx.measureText(text).width + 14,
      th = font + 9
    for (const [left, top] of [
      [u - tw / 2, v - th - 11],
      [u - tw / 2, v + 11],
      [u + 10, v - th / 2],
      [u - tw - 10, v - th / 2],
    ]) {
      if (
        left < 0 ||
        left + tw > w ||
        top < 0 ||
        top + th > h ||
        occupied.some(([x, y, r, b]) => left < r + 4 && left + tw > x - 4 && top < b + 4 && top + th > y - 4)
      )
        continue
      ctx.fillStyle = '#071521ee'
      ctx.strokeStyle = weight > 1 ? color + '9c' : '#28465a'
      ctx.lineWidth = 0.85
      ctx.beginPath()
      ctx.roundRect(left, top, tw, th, 4)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#ecfbff'
      ctx.fillText(text, left + tw / 2, top + th / 2 + 0.5)
      occupied.push([left, top, left + tw, top + th])
      break
    }
  }
  for (const [u, v, s, color] of markers) {
    ctx.fillStyle = ink
    ctx.strokeStyle = color
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(u, v, 7, 0, 6.29)
    ctx.fill()
    ctx.stroke()
    ctx.font = 'bold 11px sans-serif'
    ctx.fillStyle = color
    ctx.fillText(s, u, v + 0.5)
  }
  canvas.dataset.buses = String(visible.length)
  canvas.dataset.links = String(edges.length)
  canvas.dataset.meter = field ? String(field[2]) : ''
  canvas.dataset.zoom = camera.k.toFixed(3)
  return { x, y, visible, edges, flows, camera }
}
export function drawFlows(canvas: HTMLCanvasElement, screen: Screen, time: number) {
  const ctx = canvas.getContext('2d')!,
    w = canvas.clientWidth,
    h = canvas.clientHeight
  if (w < 1 || h < 1) return
  ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0)
  ctx.clearRect(0, 0, w, h)
  ctx.lineCap = 'round'
  for (const [x, y, u, v, rev, color] of screen.flows) {
    const a = u - x,
      b = v - y,
      d = Math.hypot(a, b)
    const n = clamp(Math.round(d / 127), 1, 48)
    for (let i = 0; i < n; i++) {
      const p = (i + ((time * 0.00067) % 1)) / n
      const f = rev ? 1 - p : p,
        dx = (a / d) * (rev ? -1 : 1),
        dy = (b / d) * (rev ? -1 : 1)
      const tx = x + f * a,
        ty = y + f * b
      if (!inside(tx, ty, w, h)) continue
      ctx.fillStyle = '#e9ffff'
      ctx.strokeStyle = color
      ctx.lineWidth = 0.8
      ctx.beginPath()
      ctx.moveTo(tx + dx * 4, ty + dy * 4)
      ctx.lineTo(tx - dx * 3 - dy * 2.8, ty - dy * 3 + dx * 2.8)
      ctx.lineTo(tx - dx * 3 + dy * 2.8, ty - dy * 3 - dx * 2.8)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    }
  }
}
export function pick(g: Graph, s: Screen, u: number, v: number, r = 8) {
  let best = -1,
    d = r * r
  const { x, y } = s
  for (const i of s.visible) {
    const q = (x[i] - u) ** 2 + (y[i] - v) ** 2
    if (q < d) {
      best = i
      d = q
    }
  }
  if (best !== -1 && d <= (g.table.buses[best][3] === 0 ? 36 : 5)) return best
  for (const i of s.edges) {
    const l = g.table.links[i],
      a = l[2],
      b = l[3],
      dx = x[b] - x[a],
      dy = y[b] - y[a]
    const len = dx * dx + dy * dy
    if (len < 100 && best !== -1) continue
    const k = clamp(((u - x[a]) * dx + (v - y[a]) * dy) / len, 0, 1)
    const q = (x[a] + k * dx - u) ** 2 + (y[a] + k * dy - v) ** 2 + 4
    if (q < d) {
      best = i + g.table.buses.length
      d = q
    }
  }
  return best
}
