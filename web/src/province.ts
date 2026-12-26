import type { Live } from '../../engine/runtime'
import { ownerOf } from '../../engine/authority'

// Use a province ID to navigate. The empty device prefix is valid for A0,
// so absence of a selection must never be decoded as a device prefix.
export function provinceIndex(o: Live, asset: string) {
  const hub = asset.match(/^T?U(\d+)$/)?.[1]
  if (hub !== undefined) return Number(hub)
  if (o.sections.some((s) => s.id === asset) || !asset) return -1
  return o.areas.findIndex((a) => a.id === ownerOf(asset))
}
export function deskContext(o: Live, index: number) {
  const region = o.areas[index]
  const id = region.id
  const own = o.authority?.lead === id
  const control = o.authority?.desks.includes(id) ?? false
  const role = own ? '本区调度' : control ? '协同调度' : '仅监视'
  const prefix = index === 0 ? '' : id + '-'
  const purpose = own
    ? o.course.goal
    : control
      ? (o.mission?.detail?.description ?? '核对区内出力与受入，协同当前任务')
      : o.authority?.lead !== 'N'
        ? '查看邻区交换和备用，区内设备由对方调度'
        : ((
            {
              云港: '核对港城负荷和受端备用',
              岚川: '核对岚港直流送端与水电出力',
              朔原: '核对北部风场和外送余量',
              星岚: '查看朔星直流落点与都市负荷',
              安澜: '核对中部交流通道转移潮流',
              南屿: '查看沿海受入和海岛供电',
              雪原: '核对北环西侧的送出压力',
              北辰: '核对双库出力与北部备用',
            } as Record<string, string>
          )[region.name] ?? '查看区内供电和交换')
  const local = o.mission?.detail?.focus
  const target =
    own && local && local !== 'AGC' && provinceIndex(o, local) === index
      ? local
      : prefix + (['G2', 'G3', 'G3', 'G3', 'G2', 'G3', 'G3', 'G1'][index] ?? 'G2')
  return { region, prefix, role, target, control, own, purpose }
}

// Aggregate the same published meter frame as the map. Use the province
// terminal of the step-up transformer so that losses are attributed once.
export function provinceMeasurements(o: Live, index: number) {
  const region = o.areas[index]
  const groups = Object.entries(o.zones)
    .filter(([id]) => /^(?:A\d-)?B\d+$/.test(id) && ownerOf(id) === region.id)
    .map(([, z]) => z)
  const units = o.units.filter((u) => ownerOf(u.id) === region.id)
  const demand = groups.reduce((s, z) => s + z.demand, 0)
  const unknown =
    !o.summary.valid ||
    !groups.length ||
    groups.some((g) => g.unknown > 0) ||
    units.some((u) => u.online && u.p === null)
  const generation = unknown ? null : units.reduce((s, u) => s + (u.p ?? 0), 0)
  const unserved = unknown ? null : groups.reduce((s, z) => s + z.unserved, 0)
  const reserve = unknown
    ? null
    : units.reduce((s, u) => s + (u.connected && !u.lock ? Math.max(0, u.cap - (u.p ?? 0)) : 0), 0)
  const e = o.network.edges.find((e) => e.id === 'TU' + index)
  const transfer = o.summary.valid && e && !e.unavailable && e.positions.every(Boolean) ? e.pt : null
  return { region, units, demand, generation, reserve, unknown, unserved, transfer }
}
