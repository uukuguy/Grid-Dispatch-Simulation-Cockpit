/**
 * Sparse LU in 2×2 bus blocks. Unknowns at a bus are angle and log magnitude.
 * Numbering is backbone-first, feeders last. Eliminate backwards, keeping the
 * fill graph across Newton iterations. A bad pivot is a numerical failure.
 */
function subtractProduct(m: Float64Array, k: number, a: number, b: number) {
  const p = m[a],
    q = m[a + 1],
    r = m[a + 2],
    s = m[a + 3]
  m[k] -= p * m[b] + q * m[b + 2]
  m[k + 1] -= p * m[b + 1] + q * m[b + 3]
  m[k + 2] -= r * m[b] + s * m[b + 2]
  m[k + 3] -= r * m[b + 1] + s * m[b + 3]
}
function subtractVector(m: Float64Array, b: Float64Array, i: number, j: number, k: number) {
  b[2 * i] -= m[k] * b[2 * j] + m[k + 1] * b[2 * j + 1]
  b[2 * i + 1] -= m[k + 2] * b[2 * j] + m[k + 3] * b[2 * j + 1]
}
export class SparseBlocks {
  readonly matrix: Float64Array
  readonly rhs: Float64Array
  readonly start: Int32Array
  readonly row: Int32Array
  readonly updates: Int32Array
  readonly slot: Int32Array
  constructor(
    readonly n: number,
    a: Int32Array,
    b: Int32Array
  ) {
    const lower = Array.from({ length: n }, () => new Map<number, number>())
    const locate = (i: number, j: number) =>
      i === j ? i * 4 : i > j ? lower[i].get(j)! : lower[j].get(i)! + 4
    for (let k = 0; k < a.length; k++) lower[Math.max(a[k], b[k])].set(Math.min(a[k], b[k]), 0)
    this.start = new Int32Array(n + 1)
    const rows: number[] = []
    let count = 0
    for (let i = n - 1; i >= 0; i--) {
      const neighbors = lower[i]
      const begin = rows.length
      for (const j of neighbors.keys()) {
        neighbors.set(j, 4 * n + 8 * rows.length)
        for (let k = begin; k < rows.length; k++) {
          const other = rows[k]
          lower[Math.max(j, other)].set(Math.min(j, other), 0)
        }
        rows.push(j)
      }
      count += neighbors.size ** 2
      if (count > 32_000_000) throw Error('稀疏填充超出上限，请对母线重新排序')
      this.start[i] = rows.length
    }
    this.row = Int32Array.from(rows)
    this.updates = new Int32Array(count)
    this.slot = Int32Array.from(a, (i, k) => locate(i, b[k]))
    let t = 0
    for (let i = n - 1; i >= 0; i--)
      for (let j = this.start[i + 1]; j < this.start[i]; j++)
        for (let k = this.start[i + 1]; k < this.start[i]; k++) this.updates[t++] = locate(rows[j], rows[k])
    this.matrix = new Float64Array(4 * n + 8 * rows.length)
    this.rhs = new Float64Array(n * 2)
  }
  solve() {
    const { matrix: m, rhs: b, n, row, start, updates } = this
    let cursor = 0
    for (let i = n - 1; i >= 0; i--) {
      const d = 4 * i
      const p = m[d],
        q = m[d + 1],
        r = m[d + 2],
        s = m[d + 3],
        det = p * s - q * r
      if (!Number.isFinite(det) || Math.abs(det) < 1e-14) throw Error('雅可比矩阵奇异')
      const inv = 1 / det
      const u = b[2 * i],
        v = b[2 * i + 1]
      b[2 * i] = (s * u - q * v) * inv
      b[2 * i + 1] = (p * v - r * u) * inv
      const lo = start[i + 1],
        hi = start[i]
      for (let j = lo; j < hi; j++) {
        const f = 4 * n + 8 * j
        const a0 = m[f],
          a1 = m[f + 1],
          a2 = m[f + 2],
          a3 = m[f + 3]
        m[f] = (s * a0 - q * a2) * inv
        m[f + 1] = (s * a1 - q * a3) * inv
        m[f + 2] = (p * a2 - r * a0) * inv
        m[f + 3] = (p * a3 - r * a1) * inv
      }
      for (let j = lo; j < hi; j++) {
        const rev = 4 * n + 8 * j + 4
        subtractVector(m, b, row[j], i, rev)
        for (let k = lo; k < hi; k++) subtractProduct(m, updates[cursor++], rev, 4 * n + 8 * k)
      }
    }
    for (let i = 0; i < n; i++)
      for (let j = start[i + 1]; j < start[i]; j++) subtractVector(m, b, i, row[j], 4 * n + 8 * j)
  }
}
