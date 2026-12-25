import type { Grid, Branch } from './model'
import { SparseBlocks } from './sparse'
import config from '../data/config.json'

export type SolverConfig = typeof config.solver
export type Dispatch = { p: number; target: number; cap: number; online: boolean; voltageTarget?: number }
export type Physical = {
  opened: Record<string, boolean>
  unavailable: Record<string, boolean>
  units: Record<string, Dispatch>
  dc: Record<string, Dispatch>
  factor: number
  localFactor?: { region: string; factor: number }
}
export const scaleAt = (p: Physical, region: string) =>
  p.localFactor?.region === region ? p.localFactor.factor : p.factor
export function initialPhysical(g: Grid): Physical {
  const units: Physical['units'] = {}
  for (const u of g.model.generators) {
    const p = g.initial.output[u.id]
    units[u.id] = { p, target: p, cap: u.max, online: true }
  }
  const dc: Physical['dc'] = {}
  for (const d of g.model.dc) dc[d.id] = { p: d.target, target: d.target, cap: d.limit, online: true }
  return {
    opened: Object.fromEntries(g.initial.opened.map((k) => [k, true])),
    unavailable: {},
    units,
    dc,
    factor: g.initial.factor,
  }
}
export function positions(e: Branch, s: Physical): [boolean, boolean] {
  if (e.kind === 'coupler') return [!s.opened[e.id], !s.opened[e.id]]
  return [!s.opened[e.id + ':F'], !s.opened[e.id + ':T']]
}
class Union {
  p: Int32Array
  constructor(n: number) {
    this.p = Int32Array.from({ length: n }, (_, i) => i)
  }
  root(i: number) {
    const p = this.p
    while (i !== p[i]) {
      p[i] = p[p[i]]
      i = p[i]
    }
    return i
  }
  join(i: number, j: number) {
    const a = this.root(i),
      b = this.root(j)
    this.p[Math.max(a, b)] = Math.min(a, b)
  }
}
export const SUPPLIED = 1,
  DARK = 0,
  UNVERIFIED = 2
// Connectivity, zero-impedance bus fusion and one-ended line charging are distinct.
class Topology {
  active: Uint8Array
  closed: Uint8Array
  component: Int32Array
  supply: Uint8Array
  a: Int32Array
  b: Int32Array
  g: Float64Array
  h: Float64Array
  gd: Float64Array
  hd: Float64Array
  linear: SparseBlocks
  rep: Int32Array
  ref: number
  constructor(grid: Grid, s: Physical) {
    const n = grid.buses.length
    const connected = new Union(n),
      merged = new Union(n)
    const ref = grid.busIndex.get(grid.model.boundary.bus)!
    this.closed = new Uint8Array(grid.edges.length)
    for (let k = 0; k < grid.edges.length; k++) {
      const e = grid.edges[k]
      if (s.unavailable[e.id]) continue
      const [l, r] = positions(e, s)
      this.closed[k] = +l + 2 * +r
      if (l && r) {
        connected.join(e.a, e.b)
        if (e.kind === 'coupler') merged.join(e.a, e.b)
      }
    }
    this.component = Int32Array.from(connected.p, (i) => connected.root(i))
    this.rep = Int32Array.from(merged.p, (i) => merged.root(i))
    this.ref = this.rep[ref]
    const sources = new Set(
      grid.model.generators
        .filter((g) => s.units[g.id].online)
        .map((g) => this.component[grid.busIndex.get(g.bus)!])
    )
    this.supply = Uint8Array.from(this.component, (c) =>
      c === this.component[ref] ? SUPPLIED : sources.has(c) ? UNVERIFIED : DARK
    )
    this.active = Uint8Array.from(this.rep, (p, i) => (p === i && this.supply[i] === SUPPLIED ? 1 : 0))
    this.gd = new Float64Array(n)
    this.hd = new Float64Array(n)
    const A = [],
      B = [],
      G = [],
      H = []
    for (let k = 0; k < grid.edges.length; k++) {
      const e = grid.edges[k],
        mask = this.closed[k]
      if (e.kind === 'coupler' || !mask) continue
      const i = this.rep[e.a],
        j = this.rep[e.b]
      const z = e.r * e.r + e.x * e.x,
        g = e.r / z,
        h = -e.x / z,
        d = e.charging / 2
      if (mask === 3) {
        if (!this.active[i]) continue
        if (i === j) {
          this.hd[i] += 2 * d
          continue
        }
        this.gd[i] += g
        this.gd[j] += g
        this.hd[i] += h + d
        this.hd[j] += h + d
        A.push(i)
        B.push(j)
        G.push(-g)
        H.push(-h)
      } else {
        const v = mask === 1 ? i : j
        const [gs, bs] = stub(g, h, d)
        this.gd[v] += gs
        this.hd[v] += bs
      }
    }
    this.a = Int32Array.from(A)
    this.b = Int32Array.from(B)
    this.g = Float64Array.from(G)
    this.h = Float64Array.from(H)
    this.linear = new SparseBlocks(n, this.a, this.b)
  }
}
// Eliminate the open terminal of a pi section (I_open = 0).
function stub(g: number, h: number, d: number) {
  const den = g * g + (h + d) ** 2
  return [(g * d * d) / den, 2 * d - (d * d * (h + d)) / den]
}
export interface PowerResult {
  valid: boolean
  error: string
  iterations: number
  elapsed: number
  residual: number | null
  supply: Uint8Array
  component: Int32Array
  mask: Uint8Array
  vm: Float64Array
  angle: Float64Array
  p: Float64Array
  q: Float64Array
  pt: Float64Array
  qt: Float64Array
  loading: Float64Array
  qGen: Record<string, number>
  external: number | null
  externalQ: number | null
  losses: number | null
  balance: number | null
  dc: Record<string, number>
}
const unknown = (n: number) => new Float64Array(n).fill(NaN)
export class ACSolver {
  private top?: Topology
  private key = ''
  constructor(
    readonly grid: Grid,
    readonly options: SolverConfig = config.solver
  ) {}
  solve(s: Physical): PowerResult {
    const start = performance.now()
    const { grid, options } = this,
      n = grid.buses.length,
      m = grid.edges.length,
      base = grid.model.baseMva
    const key = JSON.stringify([s.opened, s.unavailable, Object.values(s.units).map((u) => u.online)])
    if (!this.top || this.key !== key) {
      this.top = new Topology(grid, s)
      this.key = key
    }
    const t = this.top,
      { rep, active, ref, linear, a, b, g, h, gd, hd } = t
    const result: PowerResult = {
      valid: false,
      error: '',
      iterations: 0,
      elapsed: 0,
      residual: null,
      supply: t.supply,
      component: t.component,
      mask: t.closed,
      vm: unknown(n),
      angle: unknown(n),
      p: unknown(m),
      q: unknown(m),
      pt: unknown(m),
      qt: unknown(m),
      loading: unknown(m),
      qGen: {},
      external: null,
      externalQ: null,
      losses: null,
      balance: null,
      dc: {},
    }
    const v = new Float64Array(n).fill(1),
      theta = new Float64Array(n)
    const pv = new Uint8Array(n),
      p = new Float64Array(n),
      q = new Float64Array(n)
    const specP = new Float64Array(n),
      specQ = new Float64Array(n)
    let demand = 0,
      generation = 0,
      dcLoss = 0
    for (let i = 0; i < n; i++)
      if (active[rep[i]]) {
        const mw = grid.buses[i].demand * scaleAt(s, grid.buses[i].region)
        demand += mw
        specP[rep[i]] -= mw / base
        specQ[rep[i]] -= (mw * (grid.buses[i].qRatio ?? 0.245)) / base
      }
    const loadQ = specQ.slice()
    const units = grid.model.generators.filter(
      (u) => s.units[u.id].online && t.supply[grid.busIndex.get(u.bus)!] === SUPPLIED
    )
    for (const u of units) {
      const i = rep[grid.busIndex.get(u.bus)!]
      pv[i] = 1
      // A voltage order changes the PV setpoint, never the observed voltage.
      // Reactive saturation below still converts the bus to PQ for this solve.
      v[i] = s.units[u.id].voltageTarget ?? u.vm
      specP[i] += s.units[u.id].p / base
      generation += s.units[u.id].p
    }
    for (const d of grid.model.dc) {
      const i = rep[grid.busIndex.get(d.from)!],
        j = rep[grid.busIndex.get(d.to)!]
      const mw = active[i] && active[j] && s.dc[d.id].online ? s.dc[d.id].p : 0
      result.dc[d.id] = mw
      specP[i] -= mw / base
      specP[j] += (mw * (1 - d.loss)) / base
      dcLoss += mw * d.loss
    }
    v[ref] = grid.model.boundary.vm
    const { matrix: J, rhs, slot } = linear
    try {
      if (new Set(units.map((u) => rep[grid.busIndex.get(u.bus)!])).size !== units.length || pv[ref])
        throw Error('合并节点包含多个调压源，分配模型缺失')
      let settled = false
      for (let pass = 0; pass < options.qPasses && !settled; pass++) {
        let converged = false
        for (let count = 0; count <= options.iterations; count++) {
          if (performance.now() - start > options.timeoutMs) throw Error('潮流求解超时')
          J.fill(0)
          rhs.fill(0)
          for (let i = 0; i < n; i++) {
            p[i] = v[i] * v[i] * gd[i]
            q[i] = -v[i] * v[i] * hd[i]
          }
          for (let k = 0; k < a.length; k++) {
            const i = a[k],
              j = b[k],
              delta = theta[i] - theta[j],
              vv = v[i] * v[j]
            const c = vv * Math.cos(delta),
              sn = vv * Math.sin(delta)
            const fP = g[k] * c + h[k] * sn,
              fQ = g[k] * sn - h[k] * c
            const rP = g[k] * c - h[k] * sn,
              rQ = -g[k] * sn - h[k] * c
            p[i] += fP
            q[i] += fQ
            p[j] += rP
            q[j] += rQ
            const f = slot[k],
              r = f + (i > j ? 4 : -4)
            if (i !== ref) {
              J[f] += fQ
              J[f + 1] += fP
              if (!pv[i]) {
                J[f + 2] -= fP
                J[f + 3] += fQ
              }
            }
            if (j !== ref) {
              J[r] += rQ
              J[r + 1] += rP
              if (!pv[j]) {
                J[r + 2] -= rP
                J[r + 3] += rQ
              }
            }
          }
          let norm = 0
          for (let i = 0; i < n; i++) {
            const d = i * 4
            if (!active[i] || i === ref) {
              J[d] = J[d + 3] = 1
              continue
            }
            const vv = v[i] * v[i]
            J[d] = -q[i] - hd[i] * vv
            J[d + 1] = p[i] + gd[i] * vv
            rhs[i * 2] = specP[i] - p[i]
            if (pv[i]) J[d + 3] = 1
            else {
              J[d + 2] = p[i] - gd[i] * vv
              J[d + 3] = q[i] - hd[i] * vv
              rhs[i * 2 + 1] = specQ[i] - q[i]
            }
            norm = Math.max(norm, Math.abs(rhs[i * 2]), Math.abs(rhs[i * 2 + 1]))
          }
          if (!Number.isFinite(norm)) throw Error('数值异常')
          result.residual = norm
          if (norm < options.tolerance) {
            converged = true
            break
          }
          if (count === options.iterations) break
          linear.solve()
          result.iterations++
          for (let i = 0; i < n; i++) {
            theta[i] += rhs[i * 2]
            v[i] *= Math.exp(rhs[i * 2 + 1])
            if (v[i] < 0.1 || v[i] > 2) throw Error('迭代越出数值范围')
          }
        }
        if (!converged) throw Error('潮流未收敛 · 达到迭代上限')
        settled = true
        for (const u of units) {
          const i = rep[grid.busIndex.get(u.bus)!]
          const actual = (q[i] - loadQ[i]) * base
          if (pv[i] && (actual > u.qmax || actual < u.qmin)) {
            specQ[i] = loadQ[i] + Math.max(u.qmin, Math.min(u.qmax, actual)) / base
            pv[i] = 0
            settled = false
          }
        }
      }
      if (!settled) throw Error('无功限幅迭代超限')
    } catch (err) {
      result.error = err instanceof Error ? err.message : '求解器异常'
      result.elapsed = performance.now() - start
      return result
    }
    result.valid = true
    result.external = (p[ref] - specP[ref]) * base
    result.externalQ = (q[ref] - specQ[ref]) * base
    for (const u of units) {
      const i = rep[grid.busIndex.get(u.bus)!]
      result.qGen[u.id] = (q[i] - loadQ[i]) * base
    }
    for (let i = 0; i < n; i++)
      if (active[rep[i]]) {
        result.vm[i] = v[rep[i]]
        result.angle[i] = (theta[rep[i]] * 180) / Math.PI
      }
    let loss = dcLoss
    for (let k = 0; k < m; k++) {
      const e = grid.edges[k],
        mask = t.closed[k]
      if (!mask || e.kind === 'coupler') continue
      const i = rep[e.a],
        j = rep[e.b]
      if ((mask & 1 && !active[i]) || (mask & 2 && !active[j])) continue
      const z = e.r ** 2 + e.x ** 2,
        gg = e.r / z,
        hh = -e.x / z,
        d = e.charging / 2
      let fP = 0,
        fQ = 0,
        rP = 0,
        rQ = 0
      if (mask === 3) {
        const c = v[i] * v[j] * Math.cos(theta[i] - theta[j]),
          sn = v[i] * v[j] * Math.sin(theta[i] - theta[j])
        fP = gg * (v[i] ** 2 - c) - hh * sn
        fQ = hh * (c - v[i] ** 2) - gg * sn - d * v[i] ** 2
        rP = gg * (v[j] ** 2 - c) + hh * sn
        rQ = hh * (c - v[j] ** 2) + gg * sn - d * v[j] ** 2
      } else {
        const [gs, bs] = stub(gg, hh, d)
        if (mask === 1) {
          fP = gs * v[i] ** 2
          fQ = -bs * v[i] ** 2
        } else {
          rP = gs * v[j] ** 2
          rQ = -bs * v[j] ** 2
        }
      }
      result.p[k] = base * fP
      result.q[k] = base * fQ
      result.pt[k] = base * rP
      result.qt[k] = base * rQ
      result.loading[k] =
        (100 * base * Math.max(Math.hypot(fP, fQ) / v[i], Math.hypot(rP, rQ) / v[j])) / e.rate
      loss += (fP + rP) * base
    }
    result.losses = loss
    result.balance = generation + result.external - demand - loss
    result.elapsed = performance.now() - start
    return result
  }
}
