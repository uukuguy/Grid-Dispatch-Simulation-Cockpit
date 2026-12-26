// Cartogram geometry is calculated once per *static* model. Only electrical
// endpoints from the topology are ever joined. No edge is inferred by proximity.
import districts from '../../data/region-layouts.json'
import type { Atlas } from '../../engine/atlas'

export type Point = [number, number]
type Polygon = Point[]
export const WIDTH = 1440,
  HEIGHT = 858
const world: Polygon = [
  [12, 342],
  [107, 148],
  [490, 9],
  [1054, 30],
  [1426, 192],
  [1410, 536],
  [1116, 768],
  [742, 851],
  [310, 758],
  [28, 542],
]
const province: Polygon = [
  [6, 200],
  [105, 46],
  [438, 5],
  [1100, 10],
  [1312, 48],
  [1434, 204],
  [1390, 645],
  [1230, 810],
  [743, 852],
  [258, 826],
  [62, 712],
  [8, 531],
]
const sites: Record<string, Point> = {
  B1: [-0.69, -0.6],
  B2: [-0.75, 0.21],
  B3: [-0.16, -0.84],
  B4: [-0.19, -0.05],
  B5: [0.25, -0.09],
  B6: [0.63, -0.67],
  B7: [0.8, 0.11],
  B8: [0.41, 0.72],
  B9: [-0.37, 0.75],
}
const blend = (a: Point, b: Point, t: number): Point => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
function centroid(poly: Polygon): Point {
  let mx = 0,
    my = 0,
    s = 0
  for (let j = 0; j < poly.length; j++) {
    const [x, y] = poly[j],
      [u, v] = poly[(j + 1) % poly.length]
    const c = x * v - u * y
    s += c
    mx += (x + u) * c
    my += (y + v) * c
  }
  return [mx / (s * 3), my / (s * 3)]
}
function clip(poly: Polygon, nx: number, ny: number, dist: number): Polygon {
  const out: Polygon = []
  let a = poly[poly.length - 1],
    fa = a[0] * nx + a[1] * ny - dist
  for (const b of poly) {
    const fb = b[0] * nx + b[1] * ny - dist
    if (fa < 0 !== fb < 0) out.push(blend(a, b, fa / (fa - fb)))
    if (fb < 0) out.push(b)
    a = b
    fa = fb
  }
  return out
}
function partition(poly: Polygon, centers: Point[], relax: number) {
  let cells: Polygon[]
  do {
    cells = centers.map(([x, y], i) => {
      let cell = poly
      for (let j = 0; j < centers.length; j++) {
        if (i === j) continue
        const [u, v] = centers[j]
        cell = clip(cell, u - x, v - y, (u * u + v * v - x * x - y * y) / 2)
      }
      return cell
    })
    if (relax) centers = cells.map(centroid)
  } while (relax-- > 0)
  return cells
}
// Projection from a unit disc onto the boundary of a convex cell.
function project(poly: Polygon, base: Point, dx: number, dy: number, k: number): Point {
  if (!dx && !dy) return base
  let t = Infinity
  for (let j = 0; j < poly.length; j++) {
    const [x, y] = poly[j],
      [u, v] = poly[(j + 1) % poly.length]
    const nx = v - y,
      ny = x - u
    const w = nx * dx + ny * dy
    if (w > 1e-9) t = Math.min(t, ((x - base[0]) * nx + (y - base[1]) * ny) / w)
  }
  return [base[0] + dx * k * t, base[1] + dy * k * t]
}
function block(poly: Polygon, root: Point, pattern: string, n: number, side: number): Point[] {
  const mid = centroid(poly),
    rot = Math.atan2(root[1] - mid[1], root[0] - mid[0])
  const inCell = (x: number, y: number): Point => {
    const angle = Math.atan2(y, x) + rot + Math.PI * 0.75
    return project(poly, mid, Math.cos(angle), Math.sin(angle), Math.max(Math.abs(x), Math.abs(y)) * 0.866)
  }
  if (pattern === 'ring') {
    // Equal arc length along a rounded boundary. Pick the closest point as the transformer inlet.
    const rim: Point[] = []
    const bins: number[] = [0]
    for (let i = 0; i <= 96; i++) {
      const a = rot + (Math.PI * 2 * i) / 96
      const p = project(poly, mid, Math.cos(a), Math.sin(a), 0.805)
      if (i) bins.push(bins[i - 1] + Math.hypot(p[0] - rim[i - 1][0], p[1] - rim[i - 1][1]))
      rim.push(p)
    }
    let j = 1
    return Array.from({ length: n }, (_, i) => {
      const t = (bins[96] * i) / n
      while (bins[j] < t) j++
      return blend(rim[j - 1], rim[j], (t - bins[j - 1]) / (bins[j] - bins[j - 1]))
    })
  }
  if (pattern === 'tree') {
    // Binary tree in alternating boxes. Parents occupy a clear corridor
    // between their children's subtrees, including the last partial level.
    const pts: Point[] = []
    function place(i: number, x: number, y: number, w: number, h: number, vertical: boolean) {
      if (i >= n) return
      pts[i] = inCell(x, y)
      for (const d of [-1, 1])
        if (vertical) place(2 * i + (d < 0 ? 1 : 2), x, y + d * h * 0.51, w, h * 0.48, false)
        else place(2 * i + (d < 0 ? 1 : 2), x + d * w * 0.51, y, w * 0.48, h, true)
    }
    place(0, 0, 0, 1, 1, false)
    return pts
  }
  const rows = Math.ceil(n / side)
  return Array.from({ length: n }, (_, j) =>
    inCell(
      side === 1 ? 0 : (2 * (j % side)) / (side - 1) - 1,
      rows === 1 ? 0 : (2 * Math.floor(j / side)) / (rows - 1) - 1
    )
  )
}
type Area = { x: number; y: number; name: string; id: string }
export function positionAtlas(graph: Atlas, areas: Area[]) {
  const groups = new Map<number, number[]>()
  for (let i = 1; i < graph.groups.length; i++) {
    const zone = graph.groups[i][1]
    if (!groups.has(zone)) groups.set(zone, [])
    groups.get(zone)!.push(i)
  }
  const points: Point[] = Array(graph.buses.length),
    ids = new Map<string, number>()
  const cores = graph.groups[0][3]
  const anchors: Point[] = areas.map((a) => [a.x * WIDTH, a.y * HEIGHT])
  const regions = areas.length ? partition(world, anchors, 1) : [province]
  const owner = new Int16Array(graph.buses.length)
  const hubs: number[] = [],
    zones: { root: number; polygon: Polygon }[] = []
  const size: number[] = [],
    side = Math.ceil(Math.sqrt(graph.block))
  for (const [i, shape] of regions.entries()) {
    const center = centroid(shape)
    const idx = cores.filter((b) => {
      const id = graph.buses[b][0]
      if (areas.length && id === 'U' + i) {
        points[b] = blend(center, anchors[i], 0.22)
        hubs.push(b)
        owner[b] = i
        return false
      }
      return !areas.length || (!/^U\d+$/.test(id) && Number(id.match(/^A(\d+)-/)?.[1] ?? 0) === i)
    })
    const seeds = idx.map((b, j) => {
      const code = graph.buses[b][0].split('-').at(-1)!
      const region = (districts as Record<string, Record<string, number[]>>)[
        areas[i]?.name ?? graph.territory
      ]
      const xy = region?.[code]
      const [x, y] = xy
        ? [xy[0] / 600 - 1, xy[1] / 360 - 1]
        : (sites[code] ?? [Math.cos(j * 2.4), Math.sin(j * 2.4)])
      return project(shape, center, x, y, Math.min(0.86, Math.hypot(x, y) * 0.95))
    })
    const polygons = partition(shape, seeds, 1)
    size[i] = areas.length ? 1 : 0
    for (let k = 0; k < idx.length; k++) {
      const b = idx[k],
        shape = polygons[k],
        mid = centroid(shape)
      const root = (points[b] = blend(mid, seeds[k], 0.32))
      owner[b] = i
      zones.push({ root: b, polygon: shape })
      const feeders = groups.get(b) ?? []
      size[i]++
      if (!feeders.length) continue
      // Reserve the centre as an empty station plot. Apportion the
      // remaining space among feeders with centroidal Voronoi cells.
      const cells = partition(
        shape,
        [
          root,
          ...feeders.map((g, j) => {
            const a = g * 0.03 + j * 2.399963229728653
            return project(shape, mid, Math.cos(a), Math.sin(a), Math.sqrt((j + 1) / feeders.length) * 0.91)
          }),
        ],
        2
      )
      for (let j = 0; j < feeders.length; j++) {
        const [, , pattern, members] = graph.groups[feeders[j]]
        size[i] += members.length
        const coords = block(cells[j + 1], root, pattern, members.length, side)
        members.forEach((index, n) => {
          points[index] = coords[n]
          owner[index] = i
        })
      }
    }
  }
  graph.buses.forEach(([id], i) => {
    if (!points[i]?.every(Number.isFinite)) throw Error('缺少母线图形位置 ' + id)
    ids.set(id, i)
  })
  // A feeder's entry is a physical transformer to its parent bus. Never
  // connect the closest ring, or infer an entry from the shape of its name.
  const inlets = new Int32Array(graph.groups.length).fill(-1)
  graph.links.forEach(([id, , a, b, kind, group], i) => {
    ids.set(id, graph.buses.length + i)
    if (kind === 'transformer' && group && (graph.groups[group][1] === a || graph.groups[group][1] === b))
      inlets[group] = i
  })
  return { points, ids, regions, hubs, owner, size, zones, inlets }
}
export type Geometry = ReturnType<typeof positionAtlas>
