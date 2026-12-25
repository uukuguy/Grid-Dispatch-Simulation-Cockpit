import { useState, useMemo, useEffect, useRef } from 'react'
import {
  Activity,
  ArrowRight,
  ZoomIn,
  ZoomOut,
  Pause,
  Play,
  RotateCcw,
  StepForward,
  Info,
  Radio,
  Target,
} from 'lucide-react'
import { simulateSwing, onsetMhz, type SwingNetwork, type Excitation } from '../../engine/swing'
import { swingGraph } from '../../engine/swingGraph'
import { absPeak, analyseSwing } from '../../engine/swingAnalysis'
import type { Live } from '../../engine/runtime'
import type { DialogProps } from './Dialogs'
import { Modal, clock } from './ui'
import { SwingMap, signed } from './SwingMap'
import './waves.css'

const mint = '#68f4c9',
  iris = '#bfabff'
type Series = (number | null)[]
function TraceChart({
  a,
  b,
  tick,
  hz,
  seek,
}: {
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
          [pa, mint],
          [pb, iris],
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

function Experiment({
  o,
  net,
  motion,
  selected,
}: {
  o: Live
  net: SwingNetwork
  motion: boolean
  selected: string
}) {
  const choices = net.nodes.filter((n) => n.available && n.mass > 0)
  const initialSource =
    choices.find((n) => n.id === selected || o.units.some((u) => u.id === selected && n.id === u.bus)) ??
    choices.find((n) => n.role !== '外网等值') ??
    choices[0]
  const [sourceId, setSource] = useState(initialSource?.id ?? '')
  const [type, setType] = useState<Excitation['type']>('pulse')
  const [damping, setDamping] = useState<Excitation['damping']>('normal')
  const [frequency, setFrequency] = useState(0.5)
  const [pair, pin] = useState(-1)
  const [branch, setBranch] = useState(-1)
  const [zoomed, zoom] = useState(false)
  const [speed, setSpeed] = useState(0.5)
  const [playing, play] = useState(motion)
  const [tick, setTick] = useState(motion ? 0 : 33)
  const position = useRef(tick)
  const source = net.nodes.findIndex((n) => n.id === sourceId)
  const national = net.scope === 'national'
  const amplitude = (national ? 100 : o.areas.length ? 27 : 8) * (type === 'pulse' ? 1 : 0.4)
  const solution = useMemo(() => {
    try {
      const trace = simulateSwing(net, { source: sourceId, amplitude, type, damping, frequency })
      const analysis = analyseSwing(trace, source, type === 'forced' ? frequency : undefined)
      return { trace, analysis }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  }, [net, sourceId, amplitude, source, type, damping, frequency])
  const { trace, analysis } = solution
  useEffect(() => {
    if (!playing || !trace) return
    let id = 0,
      prior = 0
    const frame = (ms: number) => {
      const dt = prior ? Math.min(0.1, (ms - prior) / 1000) : 0
      prior = ms
      position.current = Math.min(trace.length - 1, position.current + dt * speed * trace.hz)
      setTick(Math.floor(position.current))
      if (position.current >= trace.length - 1) play(false)
      else id = requestAnimationFrame(frame)
    }
    id = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(id)
  }, [playing, speed, trace])
  if (!trace || !analysis) return <p className="waveWarning">{solution.error}</p>
  const seek = (i: number, run = false) => {
    position.current = i
    setTick(i)
    play(run)
  }
  const restart = () => seek(motion ? 0 : 33, motion)
  const byPhase = analysis.readings
    .map(({ phase, peak }, i) => ({
      i,
      score: i === source || phase == null ? -1 : Math.abs(phase) * Math.sqrt(peak),
    }))
    .sort((a, b) => b.score - a.score)
  const compare = pair >= 0 && pair !== source ? pair : byPhase.find((p) => p.i !== source)!.i
  const station = net.nodes[compare]
  const focus = net.edges[branch]
  const value = analysis.readings[compare]
  const choose = (i: number) => {
    pin(i)
    setBranch(-1)
  }
  const line = focus && trace.flow[branch]
  const limit = trace.length - 1
  const reset = () => {
    pin(-1)
    setBranch(-1)
    restart()
  }
  return (
    <>
      <div className="waveSetup">
        <label>
          <Target />
          扰动源
          <select
            value={sourceId}
            aria-label="振荡扰动源"
            onChange={(e) => {
              setSource(e.target.value)
              reset()
            }}
          >
            {choices.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </select>
        </label>
        <div className="waveToggle" role="group" aria-label="激励方式">
          {(['pulse', 'forced'] as const).map((m) => (
            <button
              key={m}
              aria-pressed={type === m}
              onClick={() => {
                setType(m)
                reset()
              }}
            >
              {m === 'pulse' ? '短时扰动' : '持续激励'}
            </button>
          ))}
        </div>
        {type === 'forced' && (
          <label>
            激励频率
            <select
              value={frequency}
              aria-label="激励频率"
              onChange={(e) => {
                setFrequency(+e.target.value)
                reset()
              }}
            >
              {[0.25, 0.375, 0.5, 0.625, 0.75, 1, 1.25].map((f) => (
                <option key={f} value={f}>
                  {f} Hz
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          阻尼
          <select
            value={damping}
            aria-label="等值阻尼"
            onChange={(e) => {
              setDamping(e.target.value as typeof damping)
              restart()
            }}
          >
            <option value="weak">弱阻尼</option>
            <option value="normal">常规</option>
            <option value="strong">增强</option>
          </select>
        </label>
        <small>
          {type === 'pulse' ? '0.64 s 双向脉冲' : '8 s 正弦激励'} · ±{amplitude} MW
        </small>
      </div>
      <div className="waveWorkbench">
        <div className="waveCanvas">
          <div className="waveLegend">
            <span>
              频差 <em>mHz</em>
            </span>
            <small>高于 50 Hz</small>
            <small>低于 50 Hz</small>
            <span>箭头 · 增量功率</span>
          </div>
          <div className={'waveViewport' + (zoomed ? ' zoomed' : '')}>
            <SwingMap
              o={o}
              net={net}
              source={source}
              compare={compare}
              branch={branch}
              trace={trace}
              analysis={analysis}
              sample={tick}
              watch={choose}
              observeLine={setBranch}
            />
          </div>
          <button
            className="waveZoom"
            aria-label="放大振荡图"
            aria-pressed={zoomed}
            onClick={() => zoom(!zoomed)}
          >
            {zoomed ? <ZoomOut /> : <ZoomIn />}
          </button>
          <div className="waveCaption">
            <Radio />
            {focus
              ? focus.name + ' · ' + net.nodes[focus.a].name + ' → ' + net.nodes[focus.b].name
              : '点站点对比频差 · 点线路看振荡功率'}
            {national && <small>虚线直流不参与交流同步</small>}
          </div>
        </div>
        <div className="waveMeters">
          <header>
            <div>
              <small>{type === 'forced' ? '激励频率' : '源站主频估计'}</small>
              <strong>
                {type === 'forced' ? frequency : analysis.frequency ? analysis.frequency.toFixed(2) : '—'}{' '}
                <em>Hz</em>
              </strong>
            </div>
            <div>
              <small>对照站相位差</small>
              <strong>{value.phase == null ? '—' : signed(value.phase, 0) + '°'}</strong>
            </div>
          </header>
          <div className="waveListHead">
            <span>观测点</span>
            <span>首次响应</span>
            <span>Δf / mHz</span>
          </div>
          <div className={national ? 'waveStations eight' : 'waveStations'}>
            {net.nodes.map((n, i) => {
              const f = trace.frequency[i][tick],
                cross = analysis.readings[i].crossing
              return (
                <button
                  key={n.id}
                  className={i === source ? 'waveOrigin' : i === compare ? 'waveCompare' : ''}
                  data-station={n.id}
                  aria-label={n.name + '频差曲线'}
                  onClick={() => choose(i)}
                >
                  <span>{n.name}</span>
                  <span>{cross == null ? '—' : cross.toFixed(2) + ' s'}</span>
                  <span style={{ color: f == null ? '#88a3b6' : f >= 0 ? '#74dcfc' : '#ffac65' }}>
                    {f == null ? '—' : signed(f)}
                  </span>
                </button>
              )
            })}
          </div>
          <p>
            首次响应按 |Δf| 达 {onsetMhz} mHz 的首个采样点记录。相位差以扰动源为基准，接近 ±180°
            表示该分量反相。
          </p>
        </div>
      </div>
      <div className="waveTimeline">
        <div className="waveControls">
          <button
            aria-label={playing ? '暂停振荡回放' : '播放振荡回放'}
            className="wavePlay"
            onClick={() => (tick === limit ? seek(0, true) : play(!playing))}
          >
            {playing ? <Pause /> : <Play />}
          </button>
          <strong>
            {(tick / trace.hz).toFixed(2)} <small>/ {(limit / trace.hz).toFixed(0)} s</small>
          </strong>
          <button aria-label="重播振荡" onClick={() => seek(0, true)}>
            <RotateCcw />
          </button>
          <button aria-label="下一采样点" onClick={() => seek(Math.min(limit, tick + 1))}>
            <StepForward />
          </button>
          <select aria-label="振荡回放倍速" value={speed} onChange={(e) => setSpeed(+e.target.value)}>
            {[0.1, 0.25, 0.5, 1, 2].map((f) => (
              <option key={f} value={f}>
                {f}×
              </option>
            ))}
          </select>
          <div className="traceKey">
            {focus ? (
              <span>
                {focus.name} ·{' '}
                {focus.state === 'on'
                  ? 'ΔP ' + signed(line[tick]) + ' MW'
                  : focus.state === 'bus'
                    ? '母联合并'
                    : focus.state === 'trip'
                      ? '故障退出'
                      : '未投入'}
              </span>
            ) : (
              <>
                <span>
                  {net.nodes[source].name} {signed(trace.frequency[source][tick])}
                </span>
                <span>
                  {station.name} {signed(trace.frequency[compare][tick])} mHz
                </span>
              </>
            )}
          </div>
        </div>
        <TraceChart
          a={line ?? trace.frequency[source]}
          b={line ? undefined : trace.frequency[compare]}
          tick={tick}
          hz={trace.hz}
          seek={seek}
        />
      </div>
    </>
  )
}

export function Oscillations({ o, open, area, view, motion, selected }: DialogProps) {
  const [snapshot, freeze] = useState(o)
  const national = !!snapshot.areas.length
  const [scope, setScope] = useState(
    national
      ? view === 'national' || view === 'all'
        ? 'national'
        : area
          ? area.slice(0, 2)
          : 'A0'
      : snapshot.profile.id
  )
  const result = useMemo(() => {
    try {
      return { net: swingGraph(snapshot, scope) }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  }, [snapshot, scope])
  return (
    <Modal title="低频振荡传播" kicker="WIDE AREA / 01" wide cls="waves" close={() => open(null)}>
      <div className="waveScope">
        {national ? (
          <label>
            <Activity />
            <select aria-label="振荡观测范围" value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="national">国调 · 八省互联</option>
              {snapshot.areas.map((a) => (
                <option value={a.id} key={a.id}>
                  {a.name}省调
                </option>
              ))}
            </select>
          </label>
        ) : (
          <strong>{snapshot.profile.name}</strong>
        )}
        <span>
          拓扑快照 · {clock(snapshot, snapshot.measuredAt)} · v{snapshot.meterVersion}
        </span>
        {snapshot.meterVersion !== o.meterVersion && (
          <button onClick={() => freeze(o)}>
            更新快照 <ArrowRight />
          </button>
        )}
      </div>
      {result.net ? (
        <Experiment
          key={scope + snapshot.meterVersion}
          o={snapshot}
          net={result.net}
          selected={selected}
          motion={motion}
        />
      ) : (
        <p className="waveWarning">{result.error}</p>
      )}
      <div className="waveFoot">
        <Info />
        独立教学推演 · 合成惯量和阻尼 · 50 次/秒采样 · 不代表实测频率或稳定性结论，不影响演练评分。
        {o.phase === 'running' && ' 主演练仍在运行。'}
      </div>
    </Modal>
  )
}
