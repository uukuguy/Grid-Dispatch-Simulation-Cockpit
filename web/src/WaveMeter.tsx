import { useState, useMemo } from 'react'
import { absPeak } from '../../engine/swingAnalysis'
import { harmonic, component, bands, activeTransfer, timedPeriod } from '../../engine/waveMeter'
import type { SwingTrace, SwingNetwork } from '../../engine/swing'
import './meter.css'
const mint = '#68f4c9',
  iris = '#bfabff'
type Series = (number | null)[]
function TraceChart({
  a,
  b,
  tick,
  hz,
  seek,
  pair,
  marks = [],
}: {
  pair: boolean
  marks?: (number | undefined)[]
  a: Series
  b?: Series
  tick: number
  hz: number
  seek: (x: number) => void
}) {
  const [pa, pb, range] = useMemo(() => {
    const extent = Math.max(absPeak(a), b ? absPeak(b) : 0, 1)
    function series(seq: Series) {
      let path = '',
        join = false
      for (let i = 0; i < seq.length; i++) {
        const v = seq[i]
        if (v == null) {
          join = false
          continue
        }
        path += (join ? ' L' : ' M') + i + ' ' + (52 - (46 * v) / extent).toFixed(2)
        join = true
      }
      return path
    }
    return [series(a), b && series(b), extent] as const
  }, [a, b])
  return (
    <div className="traceChart">
      <svg viewBox={'0 0 ' + (a.length - 1) + ' 104'} preserveAspectRatio="none">
        {[6, 29, 52, 75, 98].map((y) => (
          <line key={y} x1={0} x2={a.length - 1} y1={y} y2={y} stroke={y === 52 ? '#547389' : '#223748'} />
        ))}
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((x) => (
          <line
            key={x}
            x1={((a.length - 1) * x) / 10}
            x2={((a.length - 1) * x) / 10}
            y1="4"
            y2="100"
            stroke="#223748"
          />
        ))}
        {[
          [pa, pair ? iris : mint],
          [pb, mint],
        ].map(
          ([d, color]) =>
            d && (
              <path
                key={color}
                d={d}
                fill="none"
                stroke={color}
                strokeWidth="1.75"
                vectorEffect="non-scaling-stroke"
              />
            )
        )}
        {marks.map(
          (x, i) =>
            x != null && (
              <g key={i}>
                <path d={'M' + x + ' 0V104'} stroke="#ffca83" strokeDasharray="4 2" strokeWidth="1.5" />
                <text x={x + (x > a.length - 35 ? -22 : 6)} y={i ? 98 : 16} fill="#ffca83" fontSize="17">
                  {i ? 'B' : 'A'}
                </text>
              </g>
            )
        )}
        <line stroke="#f5faff" x1={tick} y1="0" x2={tick} y2="104" strokeWidth="1.5" opacity=".8" />
      </svg>
      <small className="traceCeil">+{range.toFixed(1)}</small>
      <small className="traceFloor">−{range.toFixed(1)}</small>
      <input
        aria-label="振荡回放时刻"
        type="range"
        min={0}
        max={a.length - 1}
        step={1}
        value={tick}
        aria-valuetext={(tick / hz).toFixed(2) + ' 秒'}
        onChange={(e) => seek(+e.target.value)}
      />
      <div className="waveSeconds">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <span key={i}>{((((a.length - 1) / hz) * i) / 5).toFixed(0)} s</span>
        ))}
      </div>
    </div>
  )
}

export function WaveMeter({
  net,
  trace,
  tick,
  branch,
  a,
  b,
  seek,
  band,
  early = false,
  unit,
  defaultOpen = false,
  label,
}: {
  net: SwingNetwork
  trace: SwingTrace
  tick: number
  branch: number
  a: Series
  b?: Series
  seek: (t: number) => void
  band: number
  early?: boolean
  unit: string
  defaultOpen?: boolean
  label: string
}) {
  const [marks, mark] = useState<(number | undefined)[]>([])
  const [open, show] = useState(defaultOpen)
  const [filter, choose] = useState<number>()
  const [help, explain] = useState(false)
  const hz = trace.hz
  const start = early ? 0 : trace.length - 1 - 8 * hz
  const selection = filter ?? bands.reduce((x, y) => (Math.abs(y - band) < Math.abs(x - band) ? y : x))
  const line = net.edges[branch]
  const readings = useMemo(() => {
    const values = bands.map((k) => harmonic(a, hz, k, start))
    const extent = Math.max(1e-9, ...values.map((v) => v?.magnitude ?? 0))
    const filtered = component(values[bands.indexOf(selection)], hz, selection, a.length)
    const flow = line
      ? activeTransfer(
          harmonic(trace.flow[branch], hz, selection, start),
          harmonic(trace.frequency[line.a], hz, selection, start),
          harmonic(trace.frequency[line.b], hz, selection, start)
        )
      : null
    return { values, extent, filtered, flow }
  }, [a, hz, start, selection, line, trace, branch])
  const cursor = marks[0] != null && marks[1] != null ? timedPeriod(marks[0], marks[1], hz) : null
  const follow = (index: number) => {
    const update = marks.slice()
    update[index] = tick
    mark(update)
    seek(tick)
  }
  const direction =
    line && readings.flow != null && readings.flow !== 0
      ? net.nodes[readings.flow > 0 ? line.a : line.b].name +
        ' → ' +
        net.nodes[readings.flow > 0 ? line.b : line.a].name
      : '不明确'
  const value = readings.values[bands.indexOf(selection)]
  return (
    <>
      <TraceChart
        pair={!!b}
        a={open && filter ? readings.filtered : a}
        b={open && filter ? undefined : b}
        tick={tick}
        hz={hz}
        seek={seek}
        marks={open ? marks : undefined}
      />
      <section className="waveMeter">
        <div className="meterSwitch">
          <button
            aria-expanded={open}
            onClick={() => {
              show(!open)
              if (!open) seek(tick)
            }}
          >
            量测工具
          </button>
          {open ? (
            <>
              {['A', 'B'].map((k, j) => (
                <button key={k} aria-label={'标记游标 ' + k} onClick={() => follow(j)}>
                  {k} {marks[j] == null ? '标记' : (marks[j]! / hz).toFixed(2) + ' s'}
                </button>
              ))}
              <span>
                {cursor
                  ? 'Δt ' +
                    cursor.seconds.toFixed(2) +
                    ' s' +
                    (cursor.frequency ? ' · ' + cursor.frequency.toFixed(3) + ' Hz' : '')
                  : '在两个相邻同向峰顶标记 A、B'}
              </span>
            </>
          ) : (
            <span>量周期 · 查频谱 · 核对方向</span>
          )}
          <button
            className="readHelp"
            aria-expanded={help}
            onClick={() => {
              explain(!help)
              seek(tick)
            }}
          >
            读图帮助
          </button>
        </div>
        {open && (
          <div className="meterSpectrum">
            <div className="spectrumHead">
              <span>
                {label} · {early ? '0–8' : '12–20'} s
              </span>
              <b>
                {selection} Hz　{value ? value.magnitude.toFixed(2) + ' ' + unit : '无量测'}
              </b>
              <button aria-pressed={!filter} onClick={() => choose(undefined)}>
                原波形
              </button>
            </div>
            <div className="bandBars" role="group" aria-label="分量频谱">
              {bands.map((v, j) => (
                <button
                  key={v}
                  aria-pressed={selection === v}
                  disabled={!readings.values[j]}
                  aria-label={'查看 ' + v + ' Hz 分量'}
                  title={v + ' Hz · ' + (readings.values[j]?.magnitude.toFixed(3) ?? '—') + ' ' + unit}
                  onClick={() => {
                    choose(v)
                    seek(tick)
                  }}
                >
                  <i
                    style={{ height: ((readings.values[j]?.magnitude ?? 0) / readings.extent) * 90 + '%' }}
                  />
                  <small>{v}</small>
                </button>
              ))}
            </div>
            {line ? (
              <p className="meterDirection">
                ΔP 正向　{net.nodes[line.a].name} → {net.nodes[line.b].name}　·　{selection} Hz 有功能流　
                <strong>{direction}</strong>
              </p>
            ) : (
              <p>点频谱柱查看单个频率的波形，点线路核对功率正向和同频能流。</p>
            )}
          </div>
        )}
        {help && (
          <div className="readGuide">
            <b>独立读图例题</b>
            <p>
              ① 拖动曲线，在相邻两个波峰标记 A 和 B。若 A 在 2.40 秒，B 在 4.40 秒，周期为 2 秒，对应 1 ÷ 2 =
              0.5 Hz。不要用一峰一谷。
            </p>
            <p>
              ② 打开量测工具，点 0.5 Hz 柱，核对这个分量。色阶反映强弱，频谱取标明的 8 秒窗口，分辨率为 0.125
              Hz。单频曲线是该窗口的周期拟合。
            </p>
            <p>
              ③ 若线路正向为甲 → 乙，ΔP
              为负时瞬时增量指向甲。箭头会反转。看该频率下的有功能流，再沿相邻线路交叉核查。这里只计算 ΔP
              与角速度偏差乘积的平均值，不能单独判源。
            </p>
          </div>
        )}
      </section>
    </>
  )
}
