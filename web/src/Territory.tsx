import { provinceMeasurements, deskContext } from './province'
import { useState } from 'react'
import { ArrowRight, Compass, Globe2, MapPin, Network, Zap } from 'lucide-react'
import districts from '../../data/areas.json'
import corridors from '../../data/corridors.json'
import locations from '../../data/territories.json'
import type { DialogProps } from './Dialogs'
import type { Live } from '../../engine/runtime'
import { Modal, num } from './ui'
import relief from './art/atlas.webp'
import './territory.css'

type Place = (typeof locations)[keyof typeof locations]
export const places = locations as Record<string, Place>
export const localName = (o: Live, area: string) =>
  o.areas[area ? Number(area[1]) : 0]?.name ?? o.profile.short
export function Location({ name, open }: { name: string; open: () => void }) {
  const place = places[name]
  if (!place) return null
  return (
    <button
      className="location"
      aria-label="省网区位"
      onClick={open}
      title={name + '省 · ' + place.zone + ' · 查看互联关系'}
    >
      <Compass />
      <span>{place.zone}</span>
      <span>区位</span>
    </button>
  )
}
const xy = (i: number) => ({ x: 240 + 1080 * districts[i].x, y: 207 + 668 * districts[i].y })
const delta = (a: number, b: number, active: number) => a === active || b === active
const dc = corridors.dc.map((d) => ({ ...d, a: Number(d.from.slice(1)), b: Number(d.to.slice(1)) }))
export function Locator({
  name,
  navigate,
  compact = false,
}: {
  name: string
  navigate?: (s: string) => void
  compact?: boolean
}) {
  const current = districts.findIndex((a) => a.name === name)
  return (
    <div className={'locator' + (compact ? ' smallLocator' : '')}>
      <img draggable={false} src={relief} alt="瀚海互联经营区地形" />
      <svg viewBox="0 0 1560 1040" aria-hidden="true">
        {corridors.ac.map(([a, b]) => (
          <line
            key={a + '-' + b}
            x1={xy(a).x}
            y1={xy(a).y}
            x2={xy(b).x}
            y2={xy(b).y}
            stroke={delta(a, b, current) ? '#72ffcf' : '#9bbde1'}
            strokeWidth={compact ? 13 : 5}
            opacity={delta(a, b, current) ? 1 : 0.32}
          />
        ))}
        {dc.map(({ id, a, b }) => (
          <path
            key={id}
            d={
              'M' +
              xy(a).x +
              ' ' +
              xy(a).y +
              ' Q' +
              (xy(a).x + xy(b).x) / 2 +
              ' ' +
              ((xy(a).y + xy(b).y) / 2 + (a === 1 ? 166 : -204)) +
              ' ' +
              xy(b).x +
              ' ' +
              xy(b).y
            }
            stroke="#70ddff"
            strokeWidth={compact ? 14 : 6}
            strokeDasharray="19 10"
            opacity={delta(a, b, current) ? 1 : 0.42}
            fill="none"
          />
        ))}
      </svg>
      {districts.map((a, i) => {
        const point = xy(i),
          style = { left: point.x / 15.6 + '%', top: point.y / 10.4 + '%' }
        return navigate ? (
          <button
            className="landmark"
            key={a.id}
            aria-label={'定位' + a.name + '省'}
            aria-pressed={a.name === name}
            style={style}
            onClick={() => navigate(a.name)}
          >
            {a.name}
          </button>
        ) : (
          <i className={'mapPin' + (current === i ? ' lit' : '')} key={a.id} style={style} />
        )
      })}
    </div>
  )
}
export function Orientation({ name }: { name: string }) {
  const p = places[name]
  if (!p) return null
  return (
    <div className="orientation">
      <Locator name={name} compact />
      <div>
        <b>
          <MapPin size={13} />
          {p.zone} · {p.terrain}
        </b>
        <p>{p.context}</p>
      </div>
    </div>
  )
}
// Sending-end p and receiving-end pt are in the local terminal convention.
// DC is one-way here. At its receiving terminal the loss is already incurred.
function connections(o: Live, index: number) {
  const joint = o.areas.length > 0
  const links = []
  for (const [a, b] of corridors.ac) {
    if (!delta(a, b, index)) continue
    const id = 'X' + a + b,
      edge = o.network.edges.find((e) => e.id === id)
    const value = edge ? (a === index ? edge.p : edge.pt) : null
    links.push({
      id,
      peer: districts[a === index ? b : a].name,
      name: '交流',
      value,
      open: !!edge && (edge.unavailable || !edge.positions.every(Boolean)),
      available: joint && !!edge,
    })
  }
  for (const { id, a, b, name } of dc) {
    if (!delta(a, b, index)) continue
    const edge = o.dc.find((e) => e.id === id)
    const value = edge?.p == null ? null : a === index ? edge.p : -edge.p * (1 - edge.loss)
    links.push({
      id,
      peer: districts[a === index ? b : a].name,
      name,
      value,
      open: !!edge && !edge.online,
      available: joint && !!edge,
    })
  }
  return links
}
export function Territory({ o, area, showGeography, showProvince, provinceTask, replay, open }: DialogProps) {
  const original = localName(o, area)
  const [name, locate] = useState(places[original] ? original : districts[0].name)
  const current = districts.findIndex((a) => a.name === name)
  const region = districts[current],
    p = places[name],
    joint = o.areas.length > 0
  const links = connections(o, current)
  const measurements = joint ? provinceMeasurements(o, current) : null
  const context = joint ? deskContext(o, current) : null
  const weather = joint ? o.areaWeather?.[name] : original === name ? o.weather : null
  const jump = (id: string) => {
    open(null)
    showGeography(id)
  }
  return (
    <Modal
      wide
      cls="territory"
      title="瀚海互联经营区"
      kicker="省网区位  /  八省互联"
      close={() => open(null)}
    >
      <div className="territoryGrid">
        <section>
          <Locator name={name} navigate={locate} />
          <div className="mapNote">
            <Globe2 size={15} />
            点选省名查看地形与相邻通道
            <span>实线交流　虚线直流</span>
          </div>
        </section>
        <section>
          <div className="between">
            <h3>{name}省</h3>
            <small>{region.type}</small>
          </div>
          <strong>
            <MapPin size={14} />
            {p.zone} · {p.terrain}
            {weather && (
              <span className="stationWeather">
                {num(weather.temp)} °C · {num(weather.wind)} m/s
              </span>
            )}
          </strong>
          {measurements && (
            <div className="provinceReadings">
              <span>
                省内负荷<b>{num(measurements.demand)} MW</b>
              </span>
              <span>
                省内出力<b>{num(measurements.generation)} MW</b>
              </span>
              <span>
                上调备用<b>{num(measurements.reserve)} MW</b>
              </span>
            </div>
          )}
          <p>{p.context}</p>
          <div className="watch">
            <Zap size={15} />
            {context ? context.role + ' · ' + context.purpose : p.watch}
          </div>
          <h4>
            <Network size={15} />
            {joint ? '省间交换 · 本省端' : '省间通道 · 区位示意'}
          </h4>
          <div className="routeRows">
            {links.map(({ id, name, peer, open: out, value, available }) => {
              const direction =
                value == null
                  ? '量测未知'
                  : value === 0
                    ? '无交换'
                    : (value > 0 ? '送出 ' : '受入 ') + num(Math.abs(value), 1) + ' MW'
              const row = (
                <>
                  <b>{peer}省</b>
                  <span>{name}</span>
                  {joint ? <em>{out ? '断开' : direction}</em> : <small>{id}</small>}
                </>
              )
              return available ? (
                <button key={id} onClick={() => jump(id)}>
                  {row}
                  <ArrowRight size={12} />
                </button>
              ) : (
                <div key={id}>{row}</div>
              )
            })}
          </div>
        </section>
      </div>
      <div className="modalFoot">
        {joint ? (
          <small>当前量测 v{o.meterVersion} · 切换视图保留调度权限</small>
        ) : (
          <small>当前独立计算{original}省网。选择八省互联可查看跨省潮流。</small>
        )}
        <button className="secondary" onClick={() => open(null)}>
          返回
        </button>
        {joint ? (
          <>
            {!replay && o.mode !== 'exam' && (
              <button className="secondary" onClick={() => provinceTask(current)}>
                {name}省调任务
              </button>
            )}
            <button className="primary" onClick={() => showProvince(current)}>
              查看{name}省网 <ArrowRight />
            </button>
          </>
        ) : (
          <button className="primary" onClick={() => open('library')}>
            演练中心 <ArrowRight />
          </button>
        )}
      </div>
    </Modal>
  )
}
