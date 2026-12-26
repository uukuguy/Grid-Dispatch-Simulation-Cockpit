import type { Episode, Frame } from './episode'
import { ownerOf } from './authority'
import type { Requirement } from './workbook'

// Each condition is evaluated on measured frames, never on a command's requested set point.
// Conditions are extra gameplay goals in the synthetic exercises, not grid operating rules.
export type Criterion = { label: string; ok: (f: Frame) => boolean; read: (f: Frame) => string }
export function objective(ep: Pick<Episode, 'scenario' | 'frames' | 'grid'>) {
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
    reading: (f: Frame) => string,
    steps: Criterion[] = [{ label: description, ok: met, read: reading }]
  ) => ({
    steps,
    title,
    description,
    focus: focus === 'AGC' ? focus : pre + focus,
    met,
    reading,
    target,
    delta,
  })
  const mw = (p: number) => (Number.isFinite(p) ? p.toFixed(1) + ' MW' : '量测待核')
  const split = (title: string, description: string, focus: string, steps: Criterion[]) =>
    result(
      title,
      description,
      focus,
      (f) => steps.every((s) => s.ok(f)),
      (f) => steps.map((s) => s.read(f)).join(' · '),
      steps
    )
  const yesNo = (label: string, ok: (f: Frame) => boolean): Criterion => ({
    label,
    ok,
    read: (f) => label + (ok(f) ? ' ✓' : ' 待核'),
  })
  const minimum = (label: string, value: (f: Frame) => number, threshold: number): Criterion => ({
    label: label + ' ≥ ' + mw(threshold),
    ok: (f) => value(f) >= threshold,
    read: (f) => label + ' ' + mw(value(f)),
  })
  const crisis = ep.scenario.rubric
  if (crisis?.kind === 'incident') {
    const value = (f: Frame) =>
      crisis.metric === 'peak'
        ? (f.m.summary.peak ?? NaN)
        : crisis.metric === 'east'
          ? Math.abs(f.m.sections.find((s) => s.id === 'EAST')?.flow ?? NaN)
          : Math.max(0, -delta(f))
    const unit = crisis.metric === 'peak' ? '%' : ' MW'
    const label =
      crisis.metric === 'peak' ? '最高负载率' : crisis.metric === 'east' ? '云港交流受入' : '本地缺口'
    return result(
      '守住供电',
      course.goal,
      'SYSTEM',
      (f) => value(f) <= crisis.limit + 1e-6,
      (f) =>
        label + ' ' + (Number.isFinite(value(f)) ? value(f).toFixed(1) : '—') + ' / ' + crisis.limit + unit,
      [
        {
          label: label + ' ≤ ' + crisis.limit + unit,
          ok: (f) => value(f) <= crisis.limit + 1e-6,
          read: (f) => label + ' ' + (Number.isFinite(value(f)) ? value(f).toFixed(1) + unit : '—'),
        },
      ]
    )
  }
  if (target > 0)
    return result(
      '跟上晚峰',
      '本地增发至少 ' + mw(target),
      'AGC',
      (f) => delta(f) >= target,
      (f) => '增发 ' + mw(delta(f)) + ' / 目标 ' + mw(target)
    )
  const rubric = ep.scenario.rubric
  const asset = (key: string) =>
    ep.grid
      .name(pre + key)
      .split(' · ')
      .at(-1)!
  const detached = (f: Frame, key: string) => {
    const line = f.m.network.edges.find((e) => e.id === pre + key)
    return !!line && !line.unavailable && line.positions.length === 2 && line.positions.every((p) => !p)
  }
  // Each local target uses the actual province scale and starting dispatch.
  // Observe the public meter frames, including endpoint positions and MW ramps.
  if (rubric?.kind === 'restore') {
    const { line } = rubric
    return result(
      '顺序复电',
      '按票恢复' + asset(line) + '，先首端、后末端',
      line,
      (f) => closed(f, line),
      (f) =>
        asset(line) +
        ' · ' +
        (closed(f, line)
          ? '双端合位'
          : f.s.physical.unavailable[pre + line]
            ? '等待检修释放'
            : '检查两端分合位')
    )
  }
  if (rubric?.kind === 'transfer') {
    const { line, tie } = rubric
    return result(
      '完成检修转供',
      '投入' + asset(tie) + '后，断开' + asset(line) + '两端',
      tie,
      (f) => closed(f, tie) && detached(f, line),
      (f) =>
        asset(tie) +
        (closed(f, tie) ? '已接通' : '未接通') +
        ' · ' +
        asset(line) +
        (detached(f, line) ? '双端断开' : '待退出')
    )
  }
  if (rubric?.kind === 'support') {
    const { unit, gain } = rubric
    const replacement = (f: Frame) => delta(f) - change(f, unit)
    const goal = Math.round(gain * scale)
    return result(
      '接替出力',
      '除' + asset(unit) + '外，本省其余机组合计增发至少 ' + goal + ' MW',
      unit,
      (f) => replacement(f) + 1e-6 >= goal,
      (f) => '已接替 ' + mw(replacement(f)) + ' / ' + goal + ' MW'
    )
  }
  if (rubric?.kind === 'pair') {
    const { units, gain } = rubric
    const pair = (f: Frame) => units.reduce((sum, id) => sum + current(f, id), 0)
    const goal = Math.round(pair(ep.frames[0]) + gain * scale)
    return result(
      '双机跟踪',
      '仅由' + units.map(asset).join('、') + '参与 AGC，合计目标 ' + goal + ' MW，偏差不超过 0.5 MW',
      'AGC',
      (f) => {
        const a = f.s.agc
        return (
          a.enabled &&
          Object.values(a.weights).filter((w) => w > 0).length === units.length &&
          units.every((id) => a.weights[pre + id] > 0) &&
          Math.abs(a.mw - goal) < 0.01 &&
          a.tracking != null &&
          Math.abs(a.tracking) <= 0.5 &&
          Math.abs(pair(f) - goal) <= 0.5
        )
      },
      (f) =>
        '指定机组 ' + mw(pair(f)) + ' / ' + goal + ' MW · ' + (f.s.agc.enabled ? 'AGC 已投入' : 'AGC 未投入')
    )
  }
  if (rubric?.kind === 'regional') {
    const measure = (r: Requirement) => {
      const name = asset(r.id)
      switch (r.test) {
        case 'online':
          return {
            label: name + '投入',
            ok: (f: Frame) => closed(f, r.id),
            read: (f: Frame) => name + (closed(f, r.id) ? '已投入' : '未投入'),
          }
        case 'supply':
          return {
            label: name + '恢复供电',
            ok: (f: Frame) => live(f, r.id),
            read: (f: Frame) => name + (live(f, r.id) ? '有电' : '待恢复'),
          }
        case 'relieve': {
          const loading = (f: Frame) => f.m.network.edges.find((e) => e.id === pre + r.id)?.loading
          return {
            label: name + '保持在运且负载率 ≤ ' + r.percent + '%',
            ok: (f: Frame) => closed(f, r.id) && (loading(f) ?? Infinity) <= r.percent,
            read: (f: Frame) => name + ' ' + (loading(f)?.toFixed(1) ?? '—') + '%',
          }
        }
        default: {
          const v = Math.round(r.mw * scale)
          const changeBy = (f: Frame) =>
            r.test === 'replace'
              ? delta(f) - change(f, r.id)
              : change(f, r.id) * (r.test === 'increase' ? 1 : -1)
          const label =
            r.test === 'replace'
              ? '除' + name + '外合计增发'
              : name + (r.test === 'increase' ? '增发' : '减发')
          return {
            label: label + ' ≥ ' + v + ' MW',
            ok: (f: Frame) => changeBy(f) + 1e-6 >= v,
            read: (f: Frame) => label + ' ' + mw(changeBy(f)),
          }
        }
      }
    }
    const checks = rubric.requirements.map(measure)
    return split(rubric.label, checks.map((r) => r.label).join('，'), rubric.requirements[0].id, checks)
  }
  switch (course.id) {
    case 'cascade': {
      const drop = Math.ceil(scale * 40),
        gain = Math.ceil(scale * 30)
      return split('梯级调配', '高坝减发至少 ' + drop + ' MW，青峡与江湾合计增发至少 ' + gain + ' MW', 'G3', [
        minimum('高坝减发', (f) => -change(f, 'G3'), drop),
        minimum('下游增发', (f) => change(f, 'G2') + change(f, 'G4'), gain),
      ])
    }
    case 'lull':
      return split(
        '风电补缺',
        '苍原热电增发至少 ' + Math.round(65 * scale) + ' MW，本地出力缺额不超过初始负荷的 4%',
        'G2',
        [
          minimum('热电增发', (f) => change(f, 'G2'), Math.round(65 * scale)),
          {
            label: '本地出力缺额 ≤ 初始负荷的 4%',
            ok: (f) => delta(f) >= -demand * 0.04,
            read: (f) => '缺额 ' + mw(Math.max(0, -delta(f))),
          },
        ]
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
      return split('群岛复电', '由南湾恢复离岛医院、南屿城区及海洋观测站供电', 'L57', [
        yesNo('备用海缆接通', (f) => closed(f, 'L57')),
        ...['B8', 'B11', 'B12'].map((k) => yesNo(asset(k) + '复电', (f) => live(f, k))),
      ])
    case 'pass': {
      const flow = (f: Frame) => f.m.sections.find((s) => s.id === pre + 'RIDGE')?.flow ?? NaN
      const goal = Math.floor(flow(ep.frames[0]) * 0.88)
      return split('越岭分流', '投入山口备用线，越岭外送降至 ' + goal + ' MW 以内', 'L45', [
        yesNo('山口备用线投入', (f) => closed(f, 'L45')),
        {
          label: '越岭外送 ≤ ' + goal + ' MW',
          ok: (f) => Math.abs(flow(f)) <= goal,
          read: (f) => '越岭外送 ' + mw(flow(f)) + ' / ' + goal + ' MW',
        },
      ])
    }
    case 'storage': {
      const pump = Math.round(20 * scale),
        other = Math.round(10 * scale)
      return split(
        '联合调峰',
        '星河上下库各增发至少 ' + pump + ' MW，常规电源合计增发至少 ' + other + ' MW',
        'G1',
        [
          minimum('上库增发', (f) => change(f, 'G1'), pump),
          minimum('下库增发', (f) => change(f, 'G5'), pump),
          minimum('常规电源增发', (f) => change(f, 'G2') + change(f, 'G4'), other),
        ]
      )
    }
    case 'intertie': {
      const flow = (f: Frame) => Math.abs(f.m.sections.find((s) => s.id === 'EAST')?.flow ?? NaN)
      return split('受端驰援', '云港增发至少 180 MW，恢复云港交流受入断面裕度', 'EAST', [
        minimum('云港增发', (f) => ['G1', 'G2', 'G3'].reduce((s, id) => s + change(f, id), 0), 180),
        { label: '云港交流受入 ≤ 340 MW', ok: (f) => flow(f) <= 340, read: (f) => '交流受入 ' + mw(flow(f)) },
      ])
    }
    case 'northbound':
      return split('交直流协同', '朔星直流实送至少 480 MW，星岚科创燃机增发至少 160 MW', 'D23', [
        minimum('朔星实送', (f) => f.m.dc.find((d) => d.id === 'D23')?.p ?? NaN, 480),
        minimum('燃机增发', (f) => change(f, 'A3-G3'), 160),
      ])
    case 'loop':
      return split('北环复联', '恢复雪原朔原交流线，岚港直流实送至少 555 MW', 'X62', [
        yesNo('北环联通', (f) => closed(f, 'X62')),
        minimum('岚港实送', (f) => f.m.dc.find((d) => d.id === 'D10')?.p ?? NaN, 555),
      ])
    default:
      return undefined
  }
}
