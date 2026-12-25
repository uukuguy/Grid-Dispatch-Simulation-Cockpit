import type { Episode, Frame } from './episode'
import { ownerOf } from './authority'

// Each condition is evaluated on measured frames, never on a command's requested set point.
// Conditions are extra gameplay goals in the synthetic exercises, not grid operating rules.
export function objective(ep: Episode) {
  const { authority: desk, course, gain } = ep.scenario,
    base = ep.frames[0].m
  const local = (id: string) => !desk?.joint || desk.lead === 'N' || ownerOf(id) === desk.lead
  const pre = desk?.prefix ?? '',
    scale = desk?.multiplier ?? 1
  const current = (f: Frame, key: string) => f.m.units.find((u) => u.id === pre + key)?.p ?? NaN
  const change = (f: Frame, key: string) => current(f, key) - current(ep.frames[0], key)
  const closed = (f: Frame, key: string) => {
    const line = f.m.network.edges.find((e) => e.id === pre + key)
    return !!line && !line.unavailable && line.positions.every(Boolean)
  }
  const live = (f: Frame, key: string) => {
    const v = f.m.zones[pre + key]
    return !!v && v.unknown === 0 && v.unserved === 0 && v.min !== null
  }
  const generation = (f: Frame) => f.m.units.reduce((s, u) => s + (local(u.id) ? (u.p ?? NaN) : 0), 0)
  const demand = Object.entries(base.zones).reduce((v, [k, z]) => v + (local(k) ? z.demand : 0), 0)
  const delta = (f: Frame) => generation(f) - generation(ep.frames[0])
  const target = Math.ceil(demand * (gain ?? (course.id === 'load' ? 0.04 : 0)) * 10) / 10
  const result = (
    title: string,
    description: string,
    focus: string,
    met: (f: Frame) => boolean,
    reading: (f: Frame) => string
  ) => ({
    title,
    description,
    focus: focus === 'AGC' ? focus : pre + focus,
    met,
    reading,
    target,
    delta,
  })
  const mw = (p: number) => (Number.isFinite(p) ? p.toFixed(1) + ' MW' : '量测待核')
  if (target > 0)
    return result(
      '跟上晚峰',
      '本地增发至少 ' + mw(target),
      'AGC',
      (f) => delta(f) >= target,
      (f) => '增发 ' + mw(delta(f)) + ' / 目标 ' + mw(target)
    )
  switch (course.id) {
    case 'cascade': {
      const drop = Math.ceil(scale * 40),
        gain = Math.ceil(scale * 30)
      return result(
        '梯级调配',
        '高坝减发至少 ' + drop + ' MW，青峡与江湾合计增发至少 ' + gain + ' MW',
        'G3',
        (f) => change(f, 'G3') <= -drop && change(f, 'G2') + change(f, 'G4') >= gain,
        (f) => '高坝减发 ' + mw(-change(f, 'G3')) + ' · 下游增发 ' + mw(change(f, 'G2') + change(f, 'G4'))
      )
    }
    case 'lull':
      return result(
        '风电补缺',
        '苍原热电增发至少 ' + Math.round(65 * scale) + ' MW，本地出力缺额低于初始负荷的 4%',
        'G2',
        (f) => change(f, 'G2') >= Math.round(65 * scale) && delta(f) >= -demand * 0.04,
        (f) => '热电增发 ' + mw(change(f, 'G2')) + ' · 缺额 ' + mw(Math.max(0, -delta(f)))
      )
    case 'downtown':
      return result(
        '城区转供',
        '由核心区联络线或西城备用线转供金融城',
        'B7',
        (f) => live(f, 'B7') && (closed(f, 'L713') || closed(f, 'L714')),
        (f) => '金融城失供 ' + mw(f.m.zones[pre + 'B7']?.unserved)
      )
    case 'process':
      return result(
        '工业转供',
        '利用跨园联络恢复精密园供电，工业园主变群不过载',
        'B8',
        (f) => live(f, 'B8') && (closed(f, 'L810') || closed(f, 'C78')),
        (f) => '精密园失供 ' + mw(f.m.zones[pre + 'B8']?.unserved)
      )
    case 'island':
      return result(
        '群岛复电',
        '由南湾恢复离岛医院、南屿城区及海洋观测站供电',
        'L57',
        (f) => closed(f, 'L57') && ['B8', 'B11', 'B12'].every((k) => live(f, k)),
        (f) => '备用海缆 ' + (closed(f, 'L57') ? '已接通' : '未接通')
      )
    case 'pass': {
      const flow = (f: Frame) => f.m.sections.find((s) => s.id === pre + 'RIDGE')?.flow ?? NaN
      const goal = Math.floor(flow(ep.frames[0]) * 0.88)
      return result(
        '越岭分流',
        '投入山口备用线，越岭外送降至 ' + goal + ' MW 以内',
        'L45',
        (f) => closed(f, 'L45') && Math.abs(flow(f)) <= goal,
        (f) => '越岭外送 ' + mw(flow(f)) + ' / ' + goal + ' MW'
      )
    }
    case 'storage':
      return result(
        '联合调峰',
        '星河上下库各增发至少 ' +
          Math.round(20 * scale) +
          ' MW，常规电源合计增发至少 ' +
          Math.round(10 * scale) +
          ' MW',
        'G1',
        (f) =>
          Math.min(change(f, 'G1'), change(f, 'G5')) >= Math.round(20 * scale) &&
          change(f, 'G2') + change(f, 'G4') >= Math.round(10 * scale),
        (f) => '上库增发 ' + mw(change(f, 'G1')) + ' · 下库增发 ' + mw(change(f, 'G5'))
      )
    case 'intertie':
      return result(
        '受端驰援',
        '云港增发至少 180 MW，恢复云港交流受入断面裕度',
        'EAST',
        (f) =>
          ['G1', 'G2', 'G3'].reduce((s, id) => s + change(f, id), 0) >= 180 &&
          Math.abs(f.m.sections.find((s) => s.id === 'EAST')?.flow ?? Infinity) <= 340,
        (f) => '云港增发 ' + mw(['G1', 'G2', 'G3'].reduce((s, id) => s + change(f, id), 0)) + ' / 180 MW'
      )
    case 'northbound':
      return result(
        '交直流协同',
        '朔星直流实送至少 480 MW，星岚科创燃机增发至少 160 MW',
        'D23',
        (f) => (f.m.dc.find((d) => d.id === 'D23')?.p ?? -Infinity) >= 480 && change(f, 'A3-G3') >= 160,
        (f) =>
          '朔星实送 ' +
          mw(f.m.dc.find((d) => d.id === 'D23')?.p ?? NaN) +
          ' · 燃机增发 ' +
          mw(change(f, 'A3-G3'))
      )
    case 'loop':
      return result(
        '北环复联',
        '恢复雪原朔原交流线，岚港直流实送至少 555 MW',
        'X62',
        (f) => closed(f, 'X62') && (f.m.dc.find((d) => d.id === 'D10')?.p ?? -Infinity) >= 555,
        (f) =>
          '北环' +
          (closed(f, 'X62') ? '已联通' : '未复联') +
          ' · 岚港实送 ' +
          mw(f.m.dc.find((d) => d.id === 'D10')?.p ?? NaN)
      )
    default:
      return undefined
  }
}
