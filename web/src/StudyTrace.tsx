import { useState } from 'react'
import type { Study } from '../../engine/planning'
import { num } from './ui'
import './studyTrace.css'

const measures = [
  { key: 'peak', label: '最高负载率', unit: '%' },
  { key: 'unserved', label: '失供负荷', unit: ' MW' },
  { key: 'external', label: '外部交换', unit: ' MW' },
  { key: 'reserve', label: '上调备用', unit: ' MW' },
] as const
type Forecast = Study['trace'][number]

// Risk is accumulated on the left-hand sample of each interval. Use the
// same convention on the plot: no interpolated flows between AC solutions.
function polyline(
  series: Forecast[],
  key: (typeof measures)[number]['key'],
  x: (t: number) => number,
  y: (v: number) => number
) {
  let path = '',
    previous = false
  for (const f of series) {
    const value = f[key]
    if (previous) path += 'H' + x(f.t)
    if (value != null) path += (previous ? 'V' : 'M' + x(f.t) + ' ') + y(value)
    previous = value != null
  }
  return path
}
export function StudyTrace({ studies }: { studies: (Study | undefined)[] }) {
  const [measure, setMeasure] = useState(0)
  const [time, look] = useState(5)
  const result = studies.find(Boolean)
  if (!result) return null
  const { key, unit } = measures[measure]
  const { start, end } = result
  const interval = end.t - start
  const t = Math.min(time, interval)
  const values = studies.flatMap((s) => s?.trace.flatMap((p) => p[key] ?? []) ?? [])
  if (!values.length) return null
  const min = Math.min(...values),
    max = Math.max(...values)
  const range = Math.max(1, max - min)
  const y = (v: number) => Math.round((40 - ((v - (max + min) / 2) * 68) / range) * 100) / 100
  const x = (tick: number) => ((tick - start) * 800) / interval
  const labels = Array.from({ length: Math.min(6, interval) + 1 }, (_, i) =>
    Math.round((i * interval) / Math.min(6, interval))
  )
  const cursor = start + t
  const at = studies.map((s) => s?.trace.filter((p) => p.t <= cursor).at(-1)?.[key])
  return (
    <section className="studyTrace" aria-label="推演过程">
      <header>
        <strong>过程对比</strong>
        <select
          aria-label="推演过程指标"
          value={measure}
          onChange={(e) => setMeasure(Number(e.target.value))}
        >
          {measures.map(({ key, label }, i) => (
            <option key={key} value={i}>
              {label}
            </option>
          ))}
        </select>
        <div className="readingAt">
          <time>+{t} s</time>
          {studies.map(
            (s, i) =>
              s && (
                <b className={i ? 'second' : 'first'} key={i}>
                  {i ? 'B' : 'A'}　{num(at[i])}
                  {at[i] != null ? unit : ''}
                </b>
              )
          )}
        </div>
      </header>
      <div className="trajectory">
        <small>{num((max + min + range) / 2)}</small>
        <small>{num((max + min - range) / 2)}</small>
        <svg viewBox="0 0 800 80" preserveAspectRatio="none" aria-hidden="true">
          {[6, 40, 74].map((j) => (
            <path key={j} d={'M0 ' + j + 'H800'} stroke="#294151" />
          ))}
          {labels.map((j) => (
            <path key={j} d={'M' + x(start + j) + ' 4V76'} stroke="#223848" />
          ))}
          {studies.map(
            (s, i) =>
              s && (
                <path
                  className={'studySeries ' + (i ? 'second' : 'first')}
                  key={i}
                  d={polyline(s.trace, key, x, y)}
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="none"
                  vectorEffect="non-scaling-stroke"
                  strokeDasharray={i ? '7 4' : undefined}
                />
              )
          )}
          <path
            d={'M' + x(cursor) + ' 0V80'}
            stroke="#e2eefa"
            strokeWidth="1.4"
            opacity=".86"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {at.map(
          (v, i) =>
            v != null && (
              <i
                key={i}
                aria-hidden="true"
                className={i ? 'second' : 'first'}
                style={{ left: x(cursor) / 8 + '%', top: y(v) * 1.25 + '%' }}
              />
            )
        )}
        <input
          aria-label="推演过程时刻"
          type="range"
          min={0}
          max={interval}
          value={t}
          aria-valuetext={'第 ' + t + ' 秒'}
          onChange={(e) => look(+e.target.value)}
        />
        {labels.map((j) => (
          <span key={j} style={{ left: x(start + j) / 8 + '%' }}>
            +{j}s
          </span>
        ))}
      </div>
    </section>
  )
}
