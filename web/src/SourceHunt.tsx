import { useMemo, useState, useEffect } from 'react'
import { ArrowLeft, ChevronRight, Pause, Play, ZoomIn, ZoomOut } from 'lucide-react'
import type { Readout, Round, Verdict } from '../../engine/hunt'
import type { Live } from '../../engine/runtime'
import type { SwingTrace } from '../../engine/swing'
import { absPeak, analyseSwing } from '../../engine/swingAnalysis'
import { call } from './client'
import { WaveMeter } from './WaveMeter'
import { SwingMap, signed } from './SwingMap'
import { crests, wavefronts, response } from './ripples'
import './hunt.css'

type Point = [number, number]
type Props = { o: Live; scope: string; motion: boolean; leave: () => void }
function positions({ net, pattern, kind, block }: Readout): Point[] {
  const size = net.nodes.length - 1
  const width = Math.ceil(Math.sqrt(block)),
    rows = Math.ceil(size / width)
  return net.nodes.map((_, i): Point => {
    const j = i - 1
    if (kind === 'station' || pattern === 'ring') {
      if (!i) return kind === 'station' ? [600, 360] : [106, 360]
      const angle = (2 * Math.PI * j) / size + Math.PI
      return [608 + 455 * Math.cos(angle), 360 + 284 * Math.sin(angle)]
    }
    if (pattern === 'tree') {
      if (!i) return [600, 42]
      const depth = Math.floor(Math.log2(i))
      const count = 2 ** depth
      return [
        28 + (1144 * (i - count + 0.5)) / count,
        130 + (540 * depth) / Math.max(1, Math.floor(Math.log2(size))),
      ]
    }
    if (!i) return [60, 360]
    return [
      166 + (955 * (j % width)) / Math.max(1, width - 1),
      88 + (544 * Math.floor(j / width)) / Math.max(1, rows - 1),
    ]
  })
}
function displays(read: Readout) {
  const { trace } = read
  const scale = (values: (number | null)[][]) => (Math.max(...values.map(absPeak)) < 1 ? 1000 : 1)
  const df = scale(trace.frequency),
    mw = scale(trace.flow)
  const scaled = (row: (number | null)[], factor: number) => row.map((x) => (x == null ? null : x * factor))
  const visible: SwingTrace = {
    ...trace,
    frequency: trace.frequency.map((r) => scaled(r, df)),
    flow: trace.flow.map((r) => scaled(r, mw)),
  }
  const reference = scaled(read.reference, df)
  const analysis = analyseSwing(
    { ...visible, frequency: [...visible.frequency, reference] },
    visible.frequency.length
  )
  const units: [string, string] = [df === 1 ? 'mHz' : 'μHz', mw === 1 ? 'MW' : 'kW']
  return { trace: visible, analysis, reference, units }
}
type Focus = { node: number; line: number }
type Detector = {
  sample: number
  read: Readout
  device: Focus
  signals: ReturnType<typeof displays>
  watch: (n: number) => void
  observeLine: (i: number) => void
  source: number
}
function Terminal({ read, device, sample, signals, watch, observeLine, source }: Detector) {
  const { net, kind } = read
  const points = useMemo(() => positions(read), [read])
  const { analysis, trace, units } = signals
  const origin = useMemo(() => (source < 0 ? [] : crests(trace, source)), [trace, source])
  const r = kind === 'station' ? 22 : read.pattern === 'tree' ? 15 : net.nodes.length > 38 ? 17 : 21
  return (
    <svg viewBox="0 0 1200 720" className="huntDetail" aria-label={net.name + ' 接线'}>
      <defs>
        <pattern id="probeGrid" width="30" height="30" patternUnits="userSpaceOnUse">
          <circle cx="0" cy="0" r="1.55" fill="#254353" />
        </pattern>
      </defs>
      <rect width={1200} height={720} fill="url(#probeGrid)" />
      {source >= 0 && (
        <g
          className="wavefronts"
          transform={'translate(' + points[source].join(' ') + ')'}
          pointerEvents="none"
          aria-hidden="true"
        >
          {wavefronts(origin, sample, trace.hz, 1340).map((c) => (
            <circle
              key={c.tick}
              r={c.radius}
              fill="none"
              stroke={c.delta > 0 ? '#7fdaff' : '#ffc087'}
              opacity={c.alpha * 0.66}
              strokeWidth={3}
            />
          ))}
        </g>
      )}
      {net.edges.map((e, j) => {
        const [x, y] = points[e.a],
          [u, v] = points[e.b],
          mw = trace.flow[j][sample]
        const { ink, gain } = response(mw, analysis.peakMW, false)
        const dir = (Math.atan2(v - y, u - x) * 180) / Math.PI + ((mw ?? 0) < 0 ? 180 : 0)
        return (
          <g
            key={e.id}
            role="button"
            className="probeLink"
            tabIndex={0}
            onKeyDown={(ev) => {
              if (ev.key === 'Enter') observeLine(j)
            }}
            aria-label={'测量 ' + e.name}
            onClick={() => observeLine(j)}
          >
            <title>
              {e.name} · {signed(mw)} {units[1]}
            </title>
            <path
              d={'M' + x + ' ' + y + 'L' + u + ' ' + v}
              stroke={device.line === j ? '#c5aaff' : ink}
              strokeWidth={3 + gain * 5}
              strokeDasharray={mw == null ? '6 8' : undefined}
            />
            {gain > 0.08 && (
              <path
                transform={'translate(' + (x + u) / 2 + ' ' + (y + v) / 2 + ') rotate(' + dir + ')'}
                d="M-9 -9L10 0 -9 9 -5 0Z"
                fill={ink}
                stroke="#091625"
                strokeWidth={1.3}
              />
            )}
            <path d={'M' + x + ' ' + y + 'L' + u + ' ' + v} stroke="transparent" strokeWidth={27} />
          </g>
        )
      })}
      {net.nodes.map((n, i) => {
        const [x, y] = points[i],
          v = trace.frequency[i][sample]
        const { ink, gain } = response(v, analysis.peak)
        const unit = n.role === '合成机群'
        const label =
          i === 0
            ? '站'
            : kind === 'station'
              ? unit
                ? 'G' + parseInt(n.name)
                : String(parseInt(n.name))
              : String(i)
        return (
          <g
            key={n.id}
            className={'probePin' + (source === i ? ' originMark' : '')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter') watch(i)
            }}
            aria-label={'测量 ' + n.id}
            onClick={() => watch(i)}
            transform={'translate(' + x + ' ' + y + ')'}
          >
            <title>
              {n.name} · {signed(v)} {units[0]}
            </title>
            <circle
              r={r}
              fill={device.node === i ? '#323058' : '#0a1a2a'}
              stroke={device.node === i ? '#d2bcff' : ink}
              strokeWidth={device.node === i ? 5 : 2 + gain * 3}
              strokeDasharray={n.available ? undefined : '4 5'}
            />
            <text
              x="0"
              y="1"
              textAnchor="middle"
              dominantBaseline="middle"
              fill={!n.available ? '#758799' : source === i ? '#65ffd2' : '#e2f5ff'}
              fontSize={r > 17 ? 19 : 16}
            >
              {label}
            </text>
            {source === i && <circle r={r + 8} stroke="#68edc6" strokeWidth={3} fill="none" />}
          </g>
        )
      })}
    </svg>
  )
}
const none: Focus = { node: -1, line: -1 }
const names = ['单一信号', '跨区干扰', '同线叠加']
export function SourceHunt({ o, scope, motion, leave }: Props) {
  const [round, setRound] = useState<Round>()
  const [read, setView] = useState<Readout>()
  const [device, focus] = useState(none)
  const [answer, sealed] = useState<Verdict>()
  const [busy, spin] = useState(false)
  const [error, warn] = useState('')
  const [level, choose] = useState(1)
  const [tick, seek] = useState(0)
  const [run, play] = useState(false)
  const [zoom, enlarge] = useState(false)
  const signals = useMemo(() => (read ? displays(read) : undefined), [read])
  const hz = read?.trace.hz ?? 50
  const limit = (read?.trace.length ?? 1) - 1
  useEffect(() => {
    if (!run) return
    const start = performance.now()
    const first = tick
    let id = 0
    const draw = (t: number) => {
      const j = (first + Math.floor(((t - start) * hz) / 1000)) % (limit + 1)
      seek(j)
      id = requestAnimationFrame(draw)
    }
    id = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(id)
  }, [run, hz, limit, read])
  async function request(fn: () => Promise<void>) {
    if (busy) return
    spin(true)
    warn('')
    try {
      await fn()
    } catch (e) {
      warn((e as Error).message)
    } finally {
      spin(false)
    }
  }
  async function start() {
    await request(async () => {
      const data = await call<Round>('source-round', o.id, { version: o.version, scope, level })
      setRound(data)
      setView(data.view)
      focus(none)
      sealed(undefined)
      seek(640)
      play(motion)
    })
  }
  async function visit(view: string, highlight?: string) {
    if (!round) return
    const next =
      view === scope ? round.view : await call<Readout>('source-view', o.id, { key: round.key, view })
    setView(next)
    focus({ node: next.net.nodes.findIndex((n) => n.id === highlight), line: -1 })
    enlarge(false)
  }
  const back = (
    <button disabled={busy} className="huntBack" onClick={leave}>
      <ArrowLeft />
      退出辨源
    </button>
  )
  if (!read || !round || !signals)
    return (
      <section className="huntIntro">
        <div className="waveSetup">{back}</div>
        <div>
          <small>低频振荡　/　辨源挑战</small>
          <h3>找出持续扰动来自哪条母线</h3>
          <p>
            核对目标频率，沿交流通道查到变电站，再逐组检查馈线。所有带电的下级负荷母线都可能被抽中。锁定一次，选中目标频率的源母线才算成功。命中片区或馈线只记排查进展，不影响调度任务星级。
          </p>
          <div className="huntLevels">
            {names.map((label, i) => (
              <button key={i} aria-pressed={level === i + 1} onClick={() => choose(i + 1)} disabled={busy}>
                <b>
                  0{i + 1}　{label}
                </b>
                <span>
                  {
                    [
                      '一处持续负荷扰动，熟悉读图。',
                      '另一片区出现不同频率的波动。',
                      '同一馈线上还藏有第三处扰动。',
                    ][i]
                  }
                </span>
              </button>
            ))}
          </div>
          <p className="red" role="alert">
            {error}
          </p>
          <button className="primary" aria-busy={busy} onClick={start} disabled={busy}>
            {busy ? '正在求解机群与馈线响应…' : '开始辨源'}
          </button>
        </div>
      </section>
    )
  const { kind, net } = read
  const { trace, analysis, reference, units } = signals
  const { node, line } = device
  const point = net.nodes[node],
    edge = net.edges[line]
  const classic = kind === 'province' || kind === 'national'
  const source = answer ? net.nodes.findIndex((n) => n.id === answer.path.bus) : -1
  const watch = (node: number) => focus({ node, line: -1 })
  const observeLine = (line: number) => focus({ line, node: -1 })
  const signal = edge ? trace.flow[line] : point ? trace.frequency[node] : reference
  const next = read.next[node]
  const base = kind === 'feeder' && node > 0 && read.counts[node] > 0
  const label = edge?.name ?? point?.name ?? '惯量中心频差'
  const unit = units[edge ? 1 : 0]
  const probe = read.parent
  const lock = () =>
    request(async () => {
      const v = await call<Verdict>('source-answer', o.id, { key: round.key, bus: point.id })
      sealed(v)
      await visit(v.path.feeder, v.path.bus)
      seek(210)
      play(motion)
    })
  return (
    <>
      <div className="waveSetup huntTools">
        {back}
        <strong>追踪 {round.band} Hz</strong>
        <span>
          {names[level - 1]} · {round.count.toLocaleString('en-US')} 候选母线 · {round.groups} 馈线 ·{' '}
          {round.fleets} 机群
        </span>
        <button
          className="resetHunt"
          disabled={busy}
          onClick={() => {
            play(false)
            setRound(undefined)
            setView(undefined)
            warn('')
          }}
        >
          换一局
        </button>
      </div>
      {error && (
        <p className="red" role="alert">
          {error}
        </p>
      )}
      {answer && (
        <div className="huntFeedback" role="status">
          <b>
            {answer.correct
              ? '定位成功'
              : answer.feederMatch
                ? '已锁定馈线，母线有偏差'
                : answer.zoneMatch
                  ? '已锁定片区，馈线有偏差'
                  : '尚未定位'}
          </b>
          <span>
            所选 {answer.chosen}　·　源头 {answer.title}　{answer.path.bus}
          </span>
          <button onClick={() => request(() => visit(answer.path.feeder, answer.path.bus))}>回看波源</button>
        </div>
      )}
      <div className="waveWorkbench huntBoard">
        <div className="waveCanvas">
          <div className="huntPath">
            {probe && (
              <button aria-label="返回上一级" disabled={busy} onClick={() => request(() => visit(probe))}>
                <ArrowLeft />
                上级
              </button>
            )}
            <strong>{net.name}</strong>
            <span>
              {kind === 'station'
                ? '数字为馈线编号 · G 为机群'
                : kind === 'feeder'
                  ? '站为上级入口 · 数字为母线号'
                  : '点选站点或交流线'}
            </span>
            <button aria-label="缩放辨源图" onClick={() => enlarge(!zoom)}>
              {zoom ? <ZoomOut /> : <ZoomIn />}
            </button>
          </div>
          <div className={'waveViewport' + (zoom ? ' zoomed' : '')}>
            {classic ? (
              <SwingMap
                o={o}
                net={net}
                sample={tick}
                source={-1}
                compare={node}
                branch={line}
                trace={trace}
                ripples={false}
                analysis={analysis}
                watch={watch}
                observeLine={observeLine}
                units={units}
              />
            ) : (
              <Terminal {...{ read, signals, device, watch, observeLine, source, sample: tick }} />
            )}
          </div>
        </div>
        <div className="waveMeters">
          <div className="probeChoice">
            <strong>{point?.name ?? edge?.name ?? '选择观测点'}</strong>
            <small>
              {edge
                ? '正向 ' + net.nodes[edge.a].name + ' → ' + net.nodes[edge.b].name
                : point
                  ? point.id + ' · ' + point.role + (next ? ' · ' + read.counts[node] + ' 母线' : '')
                  : answer
                    ? '可回看源头及沿线量测'
                    : '按量测逐级排查，波源已隐藏'}
            </small>
            {next && (
              <button disabled={busy} onClick={() => request(() => visit(next))}>
                {kind === 'national' ? '查省网' : kind === 'province' ? '查片区' : '查馈线'}
                <ChevronRight />
              </button>
            )}
            {base && !answer && (
              <button disabled={busy} onClick={lock}>
                锁定判断
              </button>
            )}
          </div>
          <div className="waveListHead">
            <span>{kind === 'station' ? '观测支路' : '观测点'}</span>
            <span>下级母线</span>
            <span>Δf / {units[0]}</span>
          </div>
          <div className="waveStations">
            {net.nodes.map((n, i) => (
              <button
                key={n.id}
                className={node === i ? 'waveCompare' : ''}
                aria-label={'选取 ' + n.id}
                aria-pressed={node === i}
                onClick={() => watch(i)}
              >
                <span>{n.name}</span>
                <span>{read.next[i] ? read.counts[i] : '—'}</span>
                <span style={{ color: response(trace.frequency[i][tick], analysis.peak).text }}>
                  {signed(trace.frequency[i][tick])}
                </span>
              </button>
            ))}
          </div>
          <p>
            {answer
              ? '本局已锁定。查看源所在馈线，核对波纹与沿线读数。'
              : '青、琥珀表示频差正负。箭头随 ΔP 翻转，点线量测同频能流。'}
          </p>
        </div>
      </div>
      <div className="waveTimeline">
        <div className="waveControls">
          <button aria-label={run ? '暂停辨源' : '播放辨源'} className="wavePlay" onClick={() => play(!run)}>
            {run ? <Pause /> : <Play />}
          </button>
          <strong>{(tick / hz).toFixed(2)} s</strong>
          <div className={point ? 'traceKey pairTrace' : 'traceKey'}>
            <span>
              {label}　{signed(signal[tick])} {unit}
            </span>
            {point && (
              <span>
                惯量中心 {signed(reference[tick])} {unit}
              </span>
            )}
          </div>
        </div>
        <WaveMeter
          key={net.scope + ':' + node + ':' + line}
          {...{ net, tick, label, unit }}
          trace={read.trace}
          branch={line}
          a={signal}
          b={point ? reference : undefined}
          band={round.band}
          defaultOpen={!!edge}
          seek={(v) => {
            play(false)
            seek(v)
          }}
        />
      </div>
    </>
  )
}
