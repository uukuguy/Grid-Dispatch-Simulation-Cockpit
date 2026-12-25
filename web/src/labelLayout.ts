// Positions are projected with the destination matrix. Reading client rectangles
// during the camera tween would make labels chase a moving target on resize.
type Rect = { left: number; top: number; right: number; bottom: number }
type XY = [number, number]
export type LabelPath = { priority: number; anchor: number; point: (t: number) => XY }
const rect = (cx: number, cy: number, w: number, h: number): Rect => ({
  left: cx - w / 2,
  top: cy - h / 2,
  right: cx + w / 2,
  bottom: cy + h / 2,
})
const hits = (a: Rect, b: Rect, pad = 4) =>
  a.left < b.right + pad && a.right > b.left - pad && a.top < b.bottom + pad && a.bottom > b.top - pad
export function placeLabels(map: HTMLElement, lines: Map<string, LabelPath>) {
  const world = map.querySelector<HTMLElement>('.world')
  if (!world || !map.clientWidth || !map.clientHeight) return
  const m = new DOMMatrixReadOnly(world.style.transform)
  const sx = m.a * parseFloat(world.style.getPropertyValue('--label-x'))
  const sy = m.d * parseFloat(world.style.getPropertyValue('--label-scale'))
  const frame = map.getBoundingClientRect()
  const blockers =
    '.mapTools,.mapModes,.incident,.mobileTab,.stat,.pocketMission,.pocketSelection,.pocketStep'
  const occupied: Rect[] = []
  for (const el of (map.closest('.board') ?? map).querySelectorAll<HTMLElement>(blockers)) {
    const b = el.getBoundingClientRect()
    if (b.width && b.height)
      occupied.push({
        left: b.left - frame.left,
        right: b.right - frame.left,
        top: b.top - frame.top,
        bottom: b.bottom - frame.top,
      })
  }
  const project = ([x, y]: XY): XY => [m.e + x * m.a, m.f + y * m.d]
  const fixedCenter = (el: HTMLElement): XY => project([el.offsetLeft, el.offsetTop])
  const reserve = (el: HTMLElement) => {
    const [x, y] = fixedCenter(el)
    occupied.push(rect(x, y, sx * el.offsetWidth, sy * el.offsetHeight))
  }
  world.querySelectorAll<HTMLElement>('.province,.tieChip').forEach(reserve)
  const inside = (box: Rect) =>
    box.left > 2 && box.top > 2 && box.right < frame.width - 2 && box.bottom < frame.height - 2
  const free = (box: Rect) => inside(box) && !occupied.some((b) => hits(box, b))
  const writes: Array<() => void> = []
  // Labels have precedence over routine line readouts. An offset is allowed
  // only within the station footprint. The station pin itself never moves.
  for (const box of world.querySelectorAll<HTMLElement>('.nodeBox')) {
    const pin = box.parentElement!
    const [px, py] = fixedCenter(pin)
    const w = box.offsetWidth * sx,
      h = box.offsetHeight * sy
    const cx = px + (box.offsetLeft + (box.offsetWidth - pin.offsetWidth) * 0.5) * sx
    const cy = py + (box.offsetTop + (box.offsetHeight - pin.offsetHeight) * 0.5) * sy
    const original = rect(cx, cy, w, h)
    let placed = original
    if (px >= 0 && py >= 0 && px < frame.width && py < frame.height && !free(original)) {
      const candidates: XY[] = []
      for (const dy of [0, h + 6, -h - 6, -2 * (cy - py)]) {
        for (const dx of [0, 9, -9, 20, -20, 34, -34, 48, -48, 66, -66]) candidates.push([dx, dy])
      }
      candidates.sort(([a, b], [c, d]) => Math.hypot(a, 1.6 * b) - Math.hypot(c, 1.6 * d))
      for (const [dx, dy] of candidates) {
        const test = rect(cx + dx, cy + dy, w, h)
        if (free(test)) {
          placed = test
          break
        }
      }
    }
    occupied.push(placed)
    const shift = (placed.left - original.left) / sx + 'px ' + (placed.top - original.top) / sy + 'px'
    writes.push(() => {
      box.style.translate = shift
    })
  }
  const labels = [...world.querySelectorAll<HTMLElement>('.wireTag')].map((el) => ({
    el,
    line: lines.get(el.dataset.link!)!,
  }))
  labels.sort((a, b) => b.line.priority - a.line.priority)
  for (const { el, line } of labels) {
    const w = el.offsetWidth * sx,
      h = el.offsetHeight * sy
    if (!w || !h) continue
    const options = [line.anchor, 0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78, 0.14, 0.86, 0.1, 0.9]
    options.sort((a, b) => Math.abs(a - line.anchor) - Math.abs(b - line.anchor))
    let pos: XY | undefined
    for (const t of options) {
      const xy = line.point(t),
        [x, y] = project(xy)
      const cell = rect(x, y, w, h)
      if (!free(cell)) continue
      pos = xy
      occupied.push(cell)
      break
    }
    writes.push(() => {
      el.style.visibility = pos ? '' : 'hidden'
      if (pos) {
        el.style.left = pos[0] + 'px'
        el.style.top = pos[1] + 'px'
      }
    })
  }
  // Batch writes at the end, keeping pointer zoom free of layout thrashing.
  for (const apply of writes) apply()
}
