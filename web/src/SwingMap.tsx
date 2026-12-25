import { useMemo } from 'react'
import type { Live } from '../../engine/runtime'
import type { SwingNetwork, SwingTrace } from '../../engine/swing'
import type { analyseSwing } from '../../engine/swingAnalysis'
import relief from './art/atlas.webp'
import { stations, scenery } from './Map'
import { splitId } from './ui'

const positive = '#67e9ff',
  negative = '#ffac65',
  away = '#819bad'
export const signed = (x: number | null, precision = 1) =>
  x === null ? '—' : (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(precision)
type Point = [number, number]

// Keep the electrical locations fixed and displace only the labels. The
// layout is stable through the entire time series, including polarity changes.
function labels(net: SwingNetwork, points: Point[]) {
  const boxes: number[][] = []
  return points.map(([x, y], i) => {
    const w = Math.max(96, net.nodes[i].name.length * 18 + 22)
    const candidates = [
      [0, 60],
      [0, -60],
      [-w / 2 - 26, 0],
      [w / 2 + 26, 0],
      [-w / 3, 56],
      [w / 3, 56],
      [0, 82],
      [0, -82],
    ]
    let best = [x, y, w],
      cost = Infinity
    for (const [j, [dx, dy]] of candidates.entries()) {
      const a = Math.max(w / 2 + 5, Math.min(1195 - w / 2, x + dx)),
        b = Math.min(684, Math.max(36, y + dy))
      let c = j
      for (const [u, v, z] of boxes) if (Math.abs(a - u) < (z + w) / 2 + 6 && Math.abs(b - v) < 65) c += 40
      for (const [u, v] of points) if (Math.abs(a - u) < w / 2 + 18 && Math.abs(b - v) < 46) c += 12
      if (c < cost) {
        best = [a, b, w]
        cost = c
      }
    }
    boxes.push(best)
    return best
  })
}
type Props = {
  o: Live
  net: SwingNetwork
  trace: SwingTrace
  analysis: ReturnType<typeof analyseSwing>
  sample: number
  source: number
  compare: number
  branch: number
  watch: (i: number) => void
  observeLine: (j: number) => void
}
export function SwingMap({
  o,
  net,
  trace,
  analysis,
  sample,
  source,
  compare,
  branch,
  watch,
  observeLine,
}: Props) {
  const national = net.scope === 'national'
  const area = /^A[1-7]$/.test(net.scope) ? net.scope + '-' : ''
  const { points, boxes, dc, image } = useMemo(() => {
    const positions = stations(o, national ? 'national' : 'scene', area)
    const points = net.nodes.map((n) => positions[splitId(n.id)])
    const dc = (!national ? [] : o.dc).map((d) => {
      const [x, y] = positions[d.from],
        [u, v] = positions[d.to]
      return {
        id: d.id,
        online: d.online,
        d:
          'M' +
          x +
          ' ' +
          y +
          ' Q' +
          (x + u) / 2 +
          ' ' +
          ((y + v) / 2 + (d.id === 'D10' ? 166 : -204)) +
          ' ' +
          u +
          ' ' +
          v,
      }
    })
    return { points, boxes: labels(net, points), dc, image: national ? relief : scenery(o, area).image }
  }, [o, area, net, national])
  return (
    <div className="waveTerrain">
      <img src={image} alt="" draggable={false} />
      <svg viewBox="0 0 1200 720" className="waveSvg" aria-label={net.name + '振荡响应'}>
        <defs>
          <radialGradient id="upWave">
            <stop stopColor={positive} stopOpacity="0.85" />
            <stop offset="1" stopColor={positive} stopOpacity="0" />
          </radialGradient>
          <radialGradient id="downWave">
            <stop stopColor={negative} stopOpacity="0.85" />
            <stop offset="1" stopColor={negative} stopOpacity="0" />
          </radialGradient>
        </defs>
        {dc.map((d) => (
          <path
            key={d.id}
            d={d.d}
            fill="none"
            stroke={d.online ? '#75a8d0' : '#8c7580'}
            strokeDasharray="5 10"
            strokeWidth="2.4"
          >
            <title>直流通道 · 未计附加控制</title>
          </path>
        ))}
        {net.nodes.map((n, i) => {
          const value = trace.frequency[i][sample]
          if (value == null) return null
          const [x, y] = points[i],
            ratio = Math.min(1, Math.sqrt(Math.abs(value) / analysis.peak))
          return (
            <g key={n.id} pointerEvents="none" opacity={Math.min(1, ratio * 2.2)}>
              <circle
                cx={x}
                cy={y}
                r={32 + ratio * 152}
                fill={value >= 0 ? 'url(#upWave)' : 'url(#downWave)'}
                opacity=".82"
              />
              <circle
                cx={x}
                cy={y}
                r={17 + ratio * 76}
                fill="none"
                stroke={value >= 0 ? positive : negative}
                strokeWidth={1.6 + ratio * 1.7}
                opacity=".68"
              />
            </g>
          )
        })}
        {net.edges.map((e, j) => {
          const [x, y] = points[e.a],
            [u, v] = points[e.b],
            mw = trace.flow[j][sample]
          const len = Math.hypot(u - x, v - y)
          const strong = Math.sqrt(Math.min(1, Math.abs(mw ?? 0) / analysis.peakMW))
          const angle = (Math.atan2(v - y, u - x) * 180) / Math.PI
          const picked = j === branch
          const tone =
            e.state === 'trip'
              ? '#fa7275'
              : e.state === 'on' || e.state === 'bus'
                ? picked
                  ? '#fff3ab'
                  : '#c9f4ff'
                : away
          const label =
            e.state === 'trip'
              ? '故障退出'
              : e.state === 'bus'
                ? '母联合并'
                : mw == null
                  ? '未投入'
                  : 'ΔP ' + signed(mw) + ' MW'
          return (
            <g
              key={e.id}
              transform={'translate(' + x + ' ' + y + ') rotate(' + angle + ')'}
              className="waveEdge"
              role="button"
              tabIndex={0}
              aria-label={e.name + '振荡功率'}
              onClick={() => observeLine(j)}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter') observeLine(j)
              }}
            >
              <title>{e.name + ' · ' + label}</title>
              <path d={'M0 0 H' + len} stroke="#031824" strokeWidth={7 + strong * 9} opacity=".8" />
              <path
                d={'M0 0 H' + len}
                stroke={tone}
                strokeWidth={picked ? 5 + strong * 8 : 2.4 + strong * 7}
                opacity={picked ? 1 : 0.66 + 0.34 * strong}
                strokeDasharray={e.state === 'on' || e.state === 'bus' ? undefined : '12 8'}
              />
              {mw != null && strong > 0.12 && (
                <path
                  d="M-9 -8 L4 0 -9 8 M2 -8 L15 0 2 8"
                  stroke={tone}
                  fill="none"
                  strokeWidth="4"
                  strokeLinejoin="round"
                  transform={'translate(' + len * 0.5 + ' 0) rotate(' + (mw > 0 ? 0 : 180) + ')'}
                  style={{ filter: 'drop-shadow(0 1px 4px #012133)' }}
                />
              )}
              <path className="waveTarget" d={'M0 0 H' + len} stroke="transparent" strokeWidth="28" />
            </g>
          )
        })}
        {net.nodes.map((n, i) => {
          const [x, y] = points[i],
            [a, b, w] = boxes[i]
          const f = trace.frequency[i][sample],
            tone = f === null ? away : f >= 0 ? positive : negative
          const pin = i === source,
            marked = !pin && i === compare && branch < 0
          return (
            <g
              key={n.id}
              className="wavePin"
              role="button"
              tabIndex={0}
              aria-label={'对照' + n.name}
              onClick={() => watch(i)}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter') watch(i)
              }}
            >
              <title>
                {n.name + ' · ' + n.role + ' · ' + (f == null ? '失电或缺测' : signed(f) + ' mHz')}
              </title>
              <circle
                cx={x}
                cy={y}
                r="21"
                fill="#071724"
                stroke={pin ? '#67f6c6' : marked ? '#ceafff' : tone}
                strokeWidth={pin || marked ? 3 : 1.5}
              />
              <circle cx={x} cy={y} r="11" fill={tone} />
              {pin && (
                <circle
                  cx={x}
                  cy={y}
                  r="27"
                  stroke="#67f6c6"
                  strokeWidth="2.5"
                  strokeDasharray="7 6"
                  fill="none"
                />
              )}
              <rect
                x={a - w / 2}
                y={b - 28}
                width={w}
                height="56"
                rx="9"
                stroke={pin ? '#6cffd5' : marked ? '#c4a2ff' : '#6594a7'}
                strokeWidth={pin || marked ? 2.6 : 1.4}
                fill="#071725"
                fillOpacity=".93"
              />
              <text x={a} y={b - 5} fill="#f4fbff" fontSize="18" fontWeight="600">
                {n.name}
              </text>
              <text
                x={a}
                y={b + 19}
                fill={tone}
                fontWeight="600"
                fontSize="19"
                style={{ fontFamily: 'var(--num)' }}
              >
                {f == null ? (n.available ? '缺测' : '失电') : signed(f) + ' mHz'}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
