import settings from '../data/swing.json'

export type SwingStation = { id: string; name: string; mass: number; available: boolean; role: string }
export type SwingBranch = {
  id: string
  name: string
  a: number
  b: number
  k: number
  state: 'on' | 'open' | 'trip' | 'dark' | 'bus'
}
export type SwingNetwork = {
  scope: string
  name: string
  version: number
  nodes: SwingStation[]
  edges: SwingBranch[]
}
export type Excitation = {
  source: string
  type: 'pulse' | 'forced' | 'continuous'
  damping: keyof typeof settings.damping
  frequency: number
  amplitude: number
  /** A net active-power injection at a measured bus, not a rotor. */
  atBus?: boolean
}
export type SwingTrace = {
  origin: 'teaching' | 'pmu'
  hz: number
  length: number
  // Sign conventions: f - 50 Hz, in millihertz; incremental MW from a to b.
  // Missing samples are null, including switched-off or unverified equipment.
  frequency: (number | null)[][]
  flow: (number | null)[][]
}
export const onsetMhz = settings.displayThresholdMhz
export const nominalHz = settings.baseHz
const row = (n: number) => Array<number>(n).fill(0)
const matrix = (n: number, m = n) => Array.from({ length: n }, () => row(m))
const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0)

// Eliminate passive buses on the small displayed backbone. A closed coupler
// shares a single angle. W maps rotor angles to station angles and WᵀLW
// is the reduced, symmetric synchronizing matrix. No fictitious inertia is
// placed at a load or added to unsupplied regions.
export function reduceNetwork({ nodes, edges }: SwingNetwork, injection = -1) {
  if (nodes.length < 2 || nodes.length > 384) throw Error('等值模型须含 2 至 384 个电气节点')
  if (new Set(nodes.map((n) => n.id)).size !== nodes.length) throw Error('振荡观测点标识重复')
  const groups = nodes.map((_, i) => i)
  for (const e of edges) {
    if (!nodes[e.a] || !nodes[e.b] || e.a === e.b) throw Error('通道端点无效')
    if (e.state !== 'bus') continue
    const a = groups[e.a],
      b = groups[e.b]
    for (let j = 0; j < nodes.length; j++) if (groups[j] === b) groups[j] = a
  }
  const roots = [...new Set(groups.filter((_, i) => nodes[i].available))]
  const group = groups.map((g) => roots.indexOf(g)),
    n = roots.length
  const inertia = row(n),
    L = matrix(n)
  for (const [i, p] of nodes.entries()) {
    if (!Number.isFinite(p.mass) || p.mass < 0) throw Error('等值惯量无效')
    if (p.available) inertia[group[i]] += p.mass
  }
  for (const e of edges) {
    if (e.state !== 'on') continue
    const a = group[e.a],
      b = group[e.b]
    if (a < 0 || b < 0 || !(e.k > 0 && Number.isFinite(e.k))) throw Error('同步通道无效')
    L[a][a] += e.k
    L[b][b] += e.k
    L[a][b] -= e.k
    L[b][a] -= e.k
  }
  const indexes = inertia.map((_, i) => i)
  const rotors = indexes.filter((i) => inertia[i] > 0)
  const load = indexes.filter((i) => inertia[i] === 0)
  if (rotors.length < 2) throw Error('需要至少两个有电源的观测点')
  // Solve Lll θl = -Llg θg for all right-hand sides. A passive
  // island gives a singular block. Never substitute zero as its solution.
  // The last right-hand side is the distribution factor H for an optional
  // injection at an algebraic bus. It affects its angle and every branch flow.
  const augmented = load.map((i) => [
    ...load.map((j) => L[i][j]),
    ...rotors.map((j) => -L[i][j]),
    Number(group[injection] === i),
  ])
  for (let i = 0; i < load.length; i++) {
    const d = augmented[i][i]
    if (!Number.isFinite(d) || d < 1e-10) throw Error('存在未接入参考电源的观测区')
    for (let k = i; k <= n; k++) augmented[i][k] /= d
    for (let j = 0; j < load.length; j++)
      if (j !== i) {
        const f = augmented[j][i]
        if (f === 0) continue
        for (let k = i; k <= n; k++) augmented[j][k] -= f * augmented[i][k]
      }
  }
  const basis = indexes.map((i) =>
    inertia[i] === 0 ? augmented[load.indexOf(i)].slice(load.length, n) : rotors.map((j) => Number(i === j))
  )
  const W = group.map((g, i) => (nodes[i].available ? basis[g] : row(rotors.length)))
  const H = group.map((g, i) =>
    nodes[i].available && g >= 0 && inertia[g] === 0 ? augmented[load.indexOf(g)][n] : 0
  )
  const K = matrix(rotors.length)
  for (const e of edges) {
    if (e.state !== 'on') continue
    const v = W[e.a].map((x, k) => x - W[e.b][k])
    for (let i = 0; i < K.length; i++) for (let j = 0; j < K.length; j++) K[i][j] += e.k * v[i] * v[j]
  }
  const mass = rotors.map((g) => inertia[g])
  return { W, H, K, mass, index: group.map((g) => rotors.indexOf(g)) }
}

// Time base for this experiment is independent of the quasi-static exercise.
// The excitation is a balanced pulse, a limited eight-second torque or a
// sinusoid maintained throughout the recording. Only the excitation changes.
export function forcing(p: Excitation, t: number) {
  if (p.type === 'pulse') return t >= 0 && t < 0.64 ? -p.amplitude * Math.sin((2 * Math.PI * t) / 0.64) : 0
  const until = p.type === 'continuous' ? Infinity : 8
  if (t < 0 || t >= until) return 0
  const envelope = Math.min(1, t * 2, (until - t) * 2)
  return -p.amplitude * envelope * Math.sin(2 * Math.PI * p.frequency * t)
}
export function simulateSwing(net: SwingNetwork, p: Excitation): SwingTrace {
  const site = net.nodes.findIndex((n) => n.id === p.source && n.available && (p.atBus || n.mass > 0))
  if (site < 0) throw Error(p.atBus ? '请选择供电中的负荷母线' : '请选择在线电源作为扰动源')
  const { W, H, K, mass } = reduceNetwork(net, site)
  const coupling = W[site]
  if (!(p.amplitude > 0 && p.amplitude <= 300 && p.frequency >= 0.1 && p.frequency <= 2))
    throw Error('激励参数无效')
  const n = mass.length,
    dt = settings.step,
    hz = settings.sampleHz,
    rate = settings.damping[p.damping]
  const stride = Math.round(1 / (dt * hz)),
    length = settings.duration * hz + 1
  if (!Number.isFinite(rate) || Math.abs(stride * dt * hz - 1) > 1e-10) throw Error('振荡仿真参数无效')
  const frequency = net.nodes.map(() => [] as (number | null)[])
  const flow = net.edges.map(() => [] as (number | null)[])
  // A dense contiguous block keeps the inner RK4 product monomorphic even
  // when trials switch between machine counts on different networks.
  const stiffness = Float64Array.from(K.flat())
  // State is [electrical angle in radians, angular speed in rad/s].
  function derivative(t: number, y: number[], d: number[]) {
    const input = forcing(p, t)
    for (let i = 0; i < n; i++) {
      d[i] = y[i + n]
      let restoring = 0
      const offset = i * n
      for (let j = 0; j < n; j++) restoring += stiffness[offset + j] * y[j]
      d[i + n] = (coupling[i] * input - restoring) / mass[i] - rate * y[i + n]
    }
  }
  const y = row(2 * n),
    stage = row(2 * n),
    [a, b, c, d] = matrix(4, 2 * n)
  const step = (k: number[], factor: number) => {
    for (let i = 0; i < 2 * n; i++) stage[i] = y[i] + dt * factor * k[i]
  }
  for (let s = 0; s <= (length - 1) * stride; s++) {
    if (s % stride === 0) {
      if (!y.every(Number.isFinite)) throw Error('等值响应未得到有限解')
      const speed = y.slice(n)
      // For passive buses θ = Wθg + H p. Include the algebraic term in Δf
      // as well so a load perturbation is never treated as rotor torque.
      const at = s * dt
      const injection = forcing(p, at),
        rateOfChange = p.atBus ? (forcing(p, at + dt / 2) - forcing(p, at - dt / 2)) / dt : 0
      const angle = W.map((w, i) => {
        frequency[i].push(
          net.nodes[i].available ? ((dot(w, speed) + H[i] * rateOfChange) * 1000) / (2 * Math.PI) : null
        )
        return dot(w, y) + H[i] * injection
      })
      for (const [j, e] of net.edges.entries()) {
        flow[j].push(e.state === 'on' ? e.k * (angle[e.a] - angle[e.b]) : null)
      }
      if (s === (length - 1) * stride) break
    }
    const t = s * dt
    derivative(t, y, a)
    step(a, 0.5)
    derivative(t + dt / 2, stage, b)
    step(b, 0.5)
    derivative(t + dt / 2, stage, c)
    step(c, 1)
    derivative(t + dt, stage, d)
    for (let i = 0; i < 2 * n; i++) y[i] += (dt * (a[i] + 2 * b[i] + 2 * c[i] + d[i])) / 6
  }
  return { origin: 'teaching', hz, length, frequency, flow }
}
