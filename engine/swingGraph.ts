import type { Observation } from './episode'
import settings from '../data/swing.json'
import type { SwingNetwork, SwingStation, SwingBranch } from './swing'

const omega = 2 * Math.PI * settings.baseHz
const areaH: Record<string, number> = settings.areaH
const unitH: Record<string, number> = settings.unitH

// Build a small, separate teaching model solely from an observed frame. In
// particular, no scheduled outages, future topology or solver state are read.
// The virtual inertias and synchronizing coefficients are illustrative parameters.
export function swingGraph(o: Observation, scope: string): SwingNetwork {
  const national = scope === 'national'
  if (!o.summary.valid) throw Error('该帧未得到有效潮流，无法构建振荡示例')
  if (national && o.areas.length === 0) throw Error('当前模型没有省间通道')
  const index = o.areas.findIndex((a) => a.id === scope)
  if (!national && o.areas.length && index < 0) throw Error('请先选择观测省网')
  const pre = index > 0 ? scope + '-' : ''
  const buses = o.network.buses.filter((b) =>
    national ? /^U\d+$/.test(b.id) : b.id.startsWith(pre) && /^B\d+$/.test(b.id.slice(pre.length))
  )
  if (!buses.length) throw Error('当前快照缺少主网位置')
  const nodes: SwingStation[] = buses.map((b) => {
    if (b.supply === 2 || b.missing || (b.supply === 1 && (b.vm == null || b.angle == null)))
      throw Error(b.name + '量测或参考电源待核，无法构建振荡示例')
    const available = b.supply === 1
    const region = national ? o.areas[Number(b.id.slice(1))] : undefined
    const boundary = !region && b.id === pre + 'B9'
    const gens = o.units.filter(
      (u) =>
        u.connected &&
        (region ? u.id.startsWith(region.id === 'A0' ? 'G' : region.id + '-G') : u.bus === b.id)
    )
    const hs = gens.reduce(
      (h, u) => h + (region ? (areaH[region.id] ?? 4.5) : (unitH[u.type[0]] ?? 4.5)) * u.max,
      0
    )
    const m = (2 * (hs + (boundary ? settings.externalMVA * settings.externalH : 0))) / omega
    return {
      id: b.id,
      name: region ? region.name + '省' : b.name.replace(/^[^·]+ · /, ''),
      mass: available ? m : 0,
      available,
      role: region ? '省网等值' : boundary ? '外网等值' : gens.length ? '电源等值' : '观测站',
    }
  })
  const mapping = new Map(nodes.map((n, i) => [n.id, i]))
  const edges: SwingBranch[] = []
  for (const e of o.network.edges) {
    const a = mapping.get(e.from),
      b = mapping.get(e.to)
    if (a === undefined || b === undefined) continue
    const v = buses[a],
      w = buses[b]
    const state = e.unavailable
      ? 'trip'
      : !e.positions.every(Boolean)
        ? 'open'
        : !nodes[a].available || !nodes[b].available
          ? 'dark'
          : e.kind === 'coupler'
            ? 'bus'
            : 'on'
    // Use the observed voltage and angle with a synthetic transfer stiffness.
    // A closed bus coupler is an equality constraint, never a fictitious reactance.
    const c = Math.cos((((v.angle ?? 0) - (w.angle ?? 0)) * Math.PI) / 180)
    const k =
      state === 'on'
        ? (national ? 0.2 : e.kind === 'transformer' ? 0.88 : 0.53) * e.rate * (v.vm ?? 0) * (w.vm ?? 0) * c
        : 0
    if (state === 'on' && !(k > 0 && Number.isFinite(k)))
      throw Error(e.name + '不满足等值模型的正同步系数条件')
    edges.push({ id: e.id, name: e.name.replace(/^[^·]+ · /, ''), a, b, k, state })
  }
  return {
    scope,
    name: national ? '瀚海互联经营区' : index < 0 ? o.profile.name : o.areas[index].name + '省网',
    version: o.meterVersion,
    nodes,
    edges,
  }
}
