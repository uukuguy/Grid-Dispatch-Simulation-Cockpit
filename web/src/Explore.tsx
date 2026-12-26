import { matches } from './i18n/english'
import { useState, useEffect, useMemo } from 'react'
import {
  Search,
  ChevronRight,
  ArrowRight,
  ArrowUpRight,
  Network,
  TriangleAlert,
  MapPin,
  Activity,
  ZoomIn,
  ZoomOut,
  Navigation,
  LocateFixed,
} from 'lucide-react'
import type { DialogProps } from './Dialogs'
import { Field, Empty } from './Dialogs'
import type { NetworkPage, EdgeView } from '../../engine/instruments'
import {
  Modal,
  Metric,
  Plot,
  clock,
  num,
  time,
  toneFor,
  nameOf,
  lineStatus,
  prefix,
  splitId,
  busMap,
} from './ui'
import { call } from './client'
import { SwitchButtons } from './Inspector'

type Hit = { id: string; name: string; group: string; zone: string }
export function SearchBox({ o, open, select, net, home, view }: DialogProps) {
  const [q, set] = useState(''),
    [results, show] = useState<{ q: string; items: Hit[] }>(),
    [queued, queue] = useState<string>(),
    [error, fail] = useState('')
  const pending = results?.q !== q
  const list = pending ? [] : results.items
  useEffect(() => {
    if (queued === q && !pending) {
      queue(undefined)
      if (list.length) visit(list[0])
    }
  }, [queued, q, results])
  useEffect(() => {
    let live = true
    fail('')
    const timer = setTimeout(
      () =>
        call<Hit[]>('search', o.id, { q: q.trim() })
          .then((hits) => {
            if (!live) return
            const units = [...o.units, ...o.dc, ...o.sections]
              .filter((a) => matches(q, a.name, a.id))
              .map((u) => ({ id: u.id, name: u.name, group: 'core', zone: '' }))
            const items = [...units, ...hits]
            const exact = q.trim().toUpperCase()
            show({ q, items: items.sort((a, b) => Number(b.id === exact) - Number(a.id === exact)) })
          })
          .catch((e) => {
            if (live) {
              fail(e.message)
              show({ q, items: [] })
            }
          }),
      100
    )
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [q, o.id])
  function visit(h: Hit) {
    if (h.group === 'core' || view === 'all') {
      open(null)
      home()
      select(h.id)
    } else net(h.zone, h.group, h.id)
  }
  return (
    <Modal title="设备搜索" kicker={num(o.profile.buses, 0) + ' BUSES'} close={() => open(null)}>
      <div className="searchBox">
        <Search />
        <input
          placeholder="站点名称、设备编号或馈线编号"
          autoFocus
          value={q}
          onChange={(e) => {
            set(e.target.value)
            queue(undefined)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              queue(q)
            }
          }}
        />
      </div>
      <div className="list searchList">
        {list.map((h) => (
          <button key={h.id} onClick={() => visit(h)}>
            <MapPin />
            <strong>{h.name}</strong>
            <span>{h.id}</span>
            <ChevronRight />
          </button>
        ))}
        {!list.length && <Empty text={pending ? '检索中…' : error || '未找到匹配设备'} />}
      </div>
    </Modal>
  )
}
type Page = NetworkPage & { version: number }
function Schematic({ p, selected, change }: { p: Page; selected: string; change: (id: string) => void }) {
  const { buses, edges, pattern } = p,
    n = buses.length
  const xy = useMemo(() => {
    const map = new Map<string, [number, number]>()
    map.set(p.zone, [28, 158])
    buses.forEach((b, i) => {
      const theta = Math.PI + (Math.PI * 2 * i) / n
      const w = Math.ceil(Math.sqrt(n)),
        maxRow = Math.floor((n - 1) / w)
      const d = Math.floor(Math.log2(i + 1)),
        row = i + 1 - 2 ** d
      if (pattern === 'ring') map.set(b.id, [322 + 241 * Math.cos(theta), 158 + 130 * Math.sin(theta)])
      else if (pattern === 'tree')
        map.set(b.id, [
          83 + (470 * d) / Math.max(1, Math.floor(Math.log2(n))),
          15 + (285 * (row + 0.5)) / 2 ** d,
        ])
      else
        map.set(b.id, [83 + (477 * (i % w)) / (w - 1 || 1), 20 + (275 * Math.floor(i / w)) / (maxRow || 1)])
    })
    return map
  }, [p])
  return (
    <svg viewBox="0 0 600 320" className="schematic">
      {edges.map((e) => {
        const [x, y] = xy.get(e.from)!,
          [u, v] = xy.get(e.to)!
        const open = !e.positions.every(Boolean) || e.unavailable
        return (
          <g
            key={e.id}
            onClick={() => change(e.id)}
            className={'schemWire ' + (selected === e.id ? 'active' : '')}
            tabIndex={0}
            role="button"
            aria-label={e.id}
            onKeyDown={(ev) => {
              if (ev.key === 'Enter') change(e.id)
            }}
          >
            <path
              d={'M' + x + ' ' + y + ' L' + u + ' ' + v}
              stroke={
                open
                  ? '#708197'
                  : (e.loading ?? 0) > 100
                    ? 'var(--red)'
                    : e.loading == null
                      ? '#728592'
                      : '#3ea8a2'
              }
              strokeWidth="2.6"
              strokeDasharray={open ? '4 3' : undefined}
            />
            <path d={'M' + x + ' ' + y + ' L' + u + ' ' + v} stroke="transparent" strokeWidth="14" />
          </g>
        )
      })}
      <rect x="17" y="138" width="10" height="39" fill="#89bade" />
      {buses.map((b, i) => {
        const [x, y] = xy.get(b.id)!
        return (
          <g
            key={b.id}
            className="schemBus"
            onClick={() => change(b.id)}
            tabIndex={0}
            role="button"
            aria-label={b.id}
            onKeyDown={(e) => {
              if (e.key === 'Enter') change(b.id)
            }}
          >
            <circle
              cx={x}
              cy={y}
              r={selected === b.id ? 13 : 10}
              stroke={
                selected === b.id
                  ? '#fff'
                  : b.supply === 1
                    ? '#47d6b7'
                    : b.supply === 0
                      ? 'var(--red)'
                      : '#eca653'
              }
              fill={b.supply === 0 ? '#451816' : '#19354b'}
              strokeWidth={selected === b.id ? 3 : 1.4}
            />
            <text x={x} y={y + 3.5} fill="white" textAnchor="middle" fontSize="10">
              {i + 1}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
export function Detail(p: DialogProps) {
  const { o, open, order, readOnly, zone, group } = p
  const [gid, set] = useState(group),
    [list, show] = useState<Hit[]>([]),
    [d, change] = useState<Page>()
  const [selected, focus] = useState(p.focusedAsset),
    [err, fail] = useState('')
  useEffect(() => {
    void call<Hit[]>('search', o.id, { zone })
      .then((items) => {
        show(items)
        if (!group && items[0]) set(items[0].group)
      })
      .catch((e) => fail(e.message))
  }, [zone, o.id])
  useEffect(() => {
    if (!gid) return
    let live = true
    void call<Page>('detail', o.id, { group: gid, v: o.version })
      .then((a) => {
        if (live) {
          change(a)
          fail('')
          focus((key) =>
            a.buses.some((b) => b.id === key) || a.edges.some((e) => e.id === key)
              ? key
              : (a.edges[0]?.id ?? '')
          )
        }
      })
      .catch((e) => {
        if (live) fail(e.message)
      })
    return () => {
      live = false
    }
  }, [o.version, gid])
  const e = d?.edges.find((e) => e.id === selected),
    b = d?.buses.find((b) => b.id === selected)
  return (
    <Modal
      title={nameOf(o, zone) + ' · 区域接线'}
      kicker={'DISTRIBUTION / ' + zone}
      close={() => open(null)}
      wide
    >
      {err && <div className="note red">{err}</div>}
      {!list.length && !d ? (
        <Empty text="该节点没有下级接线，主网可在单线图中操作。" />
      ) : (
        <>
          <div className="between">
            <select value={gid} aria-label="供区" onChange={(ev) => set(ev.target.value)}>
              {list.map((l) => (
                <option value={l.group} key={l.id}>
                  {l.id} · {l.name}
                </option>
              ))}
            </select>
            <span className="muted">v{d?.version} · 选取线路或母线</span>
          </div>
          {d && (
            <div className="detailGrid">
              <div>
                <Schematic p={d} selected={selected} change={focus} />
                <p>左侧为上级节点，数字对应母线编号。实线为连接，虚线为断开。</p>
              </div>
              <div className="detailControls">
                <Field name="设备">
                  <select value={selected} onChange={(e) => focus(e.target.value)}>
                    {[...d.edges, ...d.buses].map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </Field>
                {e && (
                  <>
                    <h3>{e.id}</h3>
                    <p>
                      {lineStatus(e)} · {e.from} → {e.to}
                    </p>
                    <div className="metrics">
                      <Metric label="首端" value={num(e.p, 2)} unit="MW" />
                      <Metric label="负载率" value={num(e.loading)} unit="%" />
                    </div>
                    <SwitchButtons
                      edge={e}
                      o={o}
                      readOnly={readOnly || o.version !== d.version}
                      order={order}
                    />
                  </>
                )}
                {b && (
                  <>
                    <h3>{b.id}</h3>
                    <p>
                      {b.supply === 0
                        ? '失电'
                        : b.supply === 2
                          ? '孤岛未验证'
                          : b.missing
                            ? '缺测'
                            : b.vm == null
                              ? '结果未知'
                              : '有电'}{' '}
                      · {b.kv} kV
                    </p>
                    <div className="metrics">
                      <Metric label="电压" value={num(b.vm, 4)} unit="pu" />
                      <Metric label="原始负荷" value={num(b.demand, 2)} unit="MW" />
                    </div>
                    <div className="list">
                      {d.edges
                        .filter((e) => e.from === b.id || e.to === b.id)
                        .map((e) => (
                          <button key={e.id} onClick={() => focus(e.id)}>
                            {e.name}
                            <ChevronRight />
                          </button>
                        ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </Modal>
  )
}
export function Charts({ o, open, selected, select }: DialogProps) {
  const trend = o.trends
  const [choice, choose] = useState(selected)
  const e = o.network.edges.findIndex((e) => e.id === choice),
    g = o.units.findIndex((u) => u.id === choice)
  const dc = o.dc.findIndex((d) => d.id === choice),
    section = o.sections.findIndex((x) => x.id === choice)
  const bus = g >= 0 ? o.units[g].bus : choice
  const b = o.network.buses.findIndex((b) => b.id === bus)
  const labels: [string, string] = [clock(o, trend[0].t), clock(o, trend.at(-1)!.t)]
  const chart = (
    label: string,
    data: (number | null)[],
    unit: string,
    color: string,
    ghost?: (number | null)[]
  ) => {
    const valid = data.filter((n): n is number => n !== null)
    return (
      <div className="chartBlock">
        <div className="between">
          <h3>{label}</h3>
          <span style={{ color }}>
            {num(data.at(-1), unit === 'pu' ? 3 : 1)} {unit}
          </span>
        </div>
        <Plot
          data={data}
          times={trend.map((t) => t.t)}
          ghost={ghost}
          color={color}
          height={84}
          ticks
          labels={labels}
          empty="运行后显示时序样本"
        />
        <small>
          {valid.length
            ? '区间 ' +
              num(Math.min(...valid), unit === 'pu' ? 3 : 1) +
              ' – ' +
              num(Math.max(...valid), unit === 'pu' ? 3 : 1) +
              ' ' +
              unit
            : '无有效采样'}
        </small>
      </div>
    )
  }
  return (
    <Modal title="运行趋势" kicker={'MEASUREMENTS / V' + o.meterVersion} close={() => open(null)} wide>
      <div className="between">
        <select aria-label="趋势设备" value={choice} onChange={(e) => choose(e.target.value)}>
          <option value="SYSTEM">主网负荷</option>
          {[
            ...o.units,
            ...o.dc,
            ...o.sections,
            ...o.network.buses,
            ...o.network.edges.filter((l) => l.kind !== 'coupler'),
          ].map((u) => (
            <option value={u.id} key={u.id}>
              {u.name} · {u.id}
            </option>
          ))}
        </select>
        <small>
          最近 {trend.length} 个状态 · 量测 {clock(o, o.measuredAt)}
        </small>
      </div>
      <div className="chartGrid">
        {dc >= 0
          ? chart(
              '直流输送 / 虚线为计划',
              trend.map((t) => t.dc[dc][0]),
              'MW',
              'var(--cyan)',
              trend.map((t) => t.dc[dc][1])
            )
          : section >= 0
            ? chart(
                '断面潮流 / 虚线为正向限额',
                trend.map((t) => t.sections[section]),
                'MW',
                'var(--mint)',
                trend.map(() => o.sections[section].limit)
              )
            : g >= 0
              ? chart(
                  '实际出力 / 虚线为目标',
                  trend.map((t) => t.units[g][0]),
                  'MW',
                  'var(--mint)',
                  trend.map((t) => t.units[g][1])
                )
              : e >= 0
                ? chart(
                    '首端有功',
                    trend.map((t) => t.flows[e][0]),
                    'MW',
                    'var(--mint)'
                  )
                : chart(
                    '系统负荷 / 虚线为本地发电',
                    trend.map((t) => t.load),
                    'MW',
                    'var(--cyan)',
                    trend.map((t) => t.generation)
                  )}
        {section >= 0 || dc >= 0
          ? chart(
              '外部交换',
              trend.map((t) => t.exchange),
              'MW',
              'var(--cyan)'
            )
          : b >= 0
            ? chart(
                '母线电压',
                trend.map((t) => t.voltage[b]),
                'pu',
                'var(--cyan)'
              )
            : e >= 0
              ? chart(
                  '支路负载率',
                  trend.map((t) => t.flows[e][1]),
                  '%',
                  'var(--amber)'
                )
              : chart(
                  '最高负载率',
                  trend.map((t) => t.peak),
                  '%',
                  'var(--amber)'
                )}
        {chart(
          '上调备用',
          trend.map((t) => t.reserve),
          'MW',
          'var(--violet)'
        )}
        {chart(
          '失供负荷',
          trend.map((t) => t.loss),
          'MW',
          'var(--red)'
        )}
      </div>
      {o.sections.length > 0 && (
        <div className="sectionButtons">
          {o.sections.map((s) => (
            <button
              className="secondary"
              key={s.id}
              onClick={() => {
                open(null)
                select(s.id)
              }}
            >
              {s.name} · {num(s.flow)} / {s.limit} MW
              <ArrowUpRight />
            </button>
          ))}
        </div>
      )}
    </Modal>
  )
}
