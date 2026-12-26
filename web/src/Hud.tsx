import { LanguageSwitch, Repository } from './i18n/Links'
import { locale } from './i18n/locale'
import { provinceMeasurements } from './province'
import { priorityAlarms } from './ui'
import { useState, type ReactNode } from 'react'
import {
  Activity,
  ArrowUpRight,
  Bell,
  BookOpen,
  BookOpenCheck,
  ChartNoAxesCombined,
  CircleGauge,
  CircleHelp,
  Cpu,
  Flag,
  Focus,
  Fullscreen,
  Gamepad2,
  ListChecks,
  History,
  Hourglass,
  Layers,
  LayoutDashboard,
  Lightbulb,
  Maximize,
  Menu,
  Minimize,
  Monitor,
  MousePointer2,
  PanelRight,
  PanelRightClose,
  Pause,
  Play,
  PowerOff,
  Radio,
  RotateCcw,
  ShieldCheck,
  SkipForward,
  Target,
  TriangleAlert,
  UserRound,
  Volume2,
  VolumeX,
  WifiOff,
  Zap,
  Unplug,
  ArrowLeft,
  StepForward,
  ChevronUp,
  ChevronRight,
  Timer,
  GitFork,
} from 'lucide-react'
import { Brand, IconButton, Metric, Plot, clock, num, time, toneFor, type Panel } from './ui'
import type { Catalog, Live } from '../../engine/runtime'
import type { Intent } from '../../engine/commands'
export type Notice = (msg: string, type?: 'ok' | 'error' | 'normal') => void
export type BaseProps = { o: Live; catalog: Catalog; open: (p: Panel) => void; notify: Notice }
type HeaderProps = BaseProps & {
  audio: boolean
  toggleAudio: () => void
  up: boolean
  replay: boolean
  leave: () => void
}
export function Header({ o, catalog, open, audio, toggleAudio, up, replay, leave, notify }: HeaderProps) {
  const [full, setFull] = useState(false)
  const online = catalog.actor.role !== 'local'
  const status = !up
    ? '连接中断'
    : !o.summary.valid
      ? '求解异常'
      : o.summary.unknown
        ? '部分未知'
        : '交流潮流收敛'
  return (
    <header className="topbar">
      <Brand />
      <div className="gridIdentity" title={o.profile.name + ' · ' + o.authority.label}>
        <strong>{o.profile.name}</strong>
        <span>
          {o.authority.label} · {num(o.profile.buses, 0)} 母线
        </span>
      </div>
      <nav aria-label="主导航">
        <button
          className={replay ? '' : 'active'}
          aria-current={replay ? undefined : 'page'}
          disabled={!replay}
          onClick={leave}
        >
          <LayoutDashboard />
          调度驾驶舱
        </button>
        <button onClick={() => open('library')} aria-haspopup="dialog" title="选择席位、应急挑战或编排故障">
          <Gamepad2 />
          演练中心
        </button>
        <button
          className="waveNav"
          aria-label="振荡传播"
          onClick={() => open('waves')}
          title="低频振荡传播 (O)"
        >
          <Activity />
          {locale() === 'en' ? (
            'Waves'
          ) : (
            <>
              振荡<span>传播</span>
            </>
          )}
        </button>
        <button className={replay ? 'active' : ''} onClick={() => open('archive')}>
          <History />
          复盘档案
        </button>
      </nav>
      <div className="topControls">
        <button
          className={'liveState ' + (status === '交流潮流收敛' ? '' : 'amber')}
          onClick={() => open('limits')}
        >
          {up ? <Activity /> : <WifiOff />}
          <span>{status}</span>
        </button>
        <Repository />
        <LanguageSwitch />
        <IconButton title={audio ? '静音' : '开启音效'} onClick={toggleAudio}>
          {audio ? <Volume2 /> : <VolumeX />}
        </IconButton>
        <IconButton title="显示与帮助" onClick={() => open('settings')}>
          <CircleHelp />
        </IconButton>
        <IconButton
          extra="fullscreenToggle"
          title="全屏"
          onClick={async () => {
            try {
              if (document.fullscreenElement) await document.exitFullscreen()
              else await document.documentElement.requestFullscreen()
              setFull(!!document.fullscreenElement)
            } catch {
              notify('浏览器未授予全屏权限', 'error')
            }
          }}
        >
          {full ? <Minimize /> : <Maximize />}
        </IconButton>
        <button
          className={online ? 'operator' : 'operator localOperator'}
          aria-label={online ? '切换身份' : '本地练习'}
          onClick={() => open(online ? 'identity' : 'settings')}
        >
          <UserRound />
          {online && catalog.actor.role !== 'learner' && (
            <small>{catalog.actor.role === 'admin' ? '管理' : '教员'}</small>
          )}
        </button>
      </div>
    </header>
  )
}
export function Stats({ o, open, province }: { o: Live; open: (p: Panel) => void; province?: number }) {
  const m = o.summary
  const local = province === undefined ? null : provinceMeasurements(o, province)
  const flow = local?.transfer
  const scope = local?.region.name
  const stats = local
    ? [
        [Zap, scope + '负荷', local.demand, 'cyan', 'MW'],
        [Activity, '区内出力', local.generation, 'mint', 'MW'],
        [CircleGauge, '区内备用', local.reserve, 'violet', 'MW'],
        [
          PowerOff,
          local.unknown ? '失供待核' : '区内失供',
          local.unserved,
          local.unknown ? 'amber' : local.unserved ? 'red' : 'pale',
          'MW',
        ],
        [
          Radio,
          flow == null || flow === 0 ? '本区交换' : flow < 0 ? '本区受入' : '本区送出',
          flow == null ? null : Math.abs(flow),
          'cyan',
          'MW',
        ],
      ]
    : [
        [Zap, '系统负荷', m.demand, 'cyan', 'MW'],
        [Activity, '发电出力', m.generation, 'mint', 'MW'],
        [CircleGauge, '上调备用', m.reserve, m.reserveLow ? 'amber' : 'violet', 'MW'],
        [
          PowerOff,
          m.unknown || !m.valid ? '失供待核' : '失供负荷',
          m.unknown || !m.valid ? null : m.unserved,
          m.unserved ? 'red' : m.unknown || !m.valid ? 'amber' : 'pale',
          'MW',
        ],
        [ChartNoAxesCombined, '最高负载率', m.peak, toneFor(m.peak), '%'],
      ]
  return (
    <div className="stats" aria-label={scope ? scope + '电网量测' : '系统量测'}>
      {stats.map(([I, label, value, tone, unit]) => {
        const Icon = I as typeof Activity
        return (
          <button
            key={String(label)}
            title={local ? '查看' + scope + '电网量测与相邻通道' : '查看全网趋势'}
            onClick={() => open(local ? 'territory' : 'chart')}
            className={'stat ' + tone}
          >
            <span>
              <Icon size={16} />
              {String(label)}
            </span>
            <b>
              {value !== null ? num(value as number, Number(value) > 1000 ? 0 : 1) : '—'}{' '}
              <small>{String(unit)}</small>
            </b>
          </button>
        )
      })}
    </div>
  )
}
export function EventStrip({
  o,
  open,
  select,
  order,
  readOnly,
}: {
  o: Live
  open: BaseProps['open']
  select: (id: string) => void
  order: (i: Intent) => void
  readOnly: boolean
}) {
  const alerts = priorityAlarms(o)
  const [tab, change] = useState<'events' | 'alarm' | null>(null)
  const chosen = tab ?? (alerts.some((a) => a.acked === null) ? 'alarm' : 'events')
  const rows = o.logs.slice(-2).reverse()
  const count = alerts.filter((a) => a.acked === null).length
  return (
    <div className="eventStrip">
      <div className="eventTabs">
        <button className={chosen === 'alarm' ? 'active' : ''} onClick={() => change('alarm')}>
          <Bell />
          实时告警 <b className={count ? 'hot' : ''}>{count}</b>
        </button>
        <button className={chosen === 'events' ? 'active' : ''} onClick={() => change('events')}>
          <History />
          事件日志
        </button>
      </div>
      <div className="eventRows">
        {chosen === 'alarm' ? (
          alerts.length ? (
            alerts.slice(0, 2).map((a) => (
              <div key={a.id}>
                <time>{clock(o, a.since)}</time>
                <span className={'eventBadge ' + (a.level === 'critical' ? 'red' : 'amber')}>
                  {a.level === 'critical' ? '紧急' : '告警'}
                </span>
                <button onClick={() => select(a.target)}>{a.text}</button>
                {a.acked !== null ? (
                  <span className="muted">已确认</span>
                ) : (
                  <button
                    className="ack"
                    disabled={readOnly}
                    onClick={() => order({ kind: 'ack', target: a.id })}
                  >
                    确认
                  </button>
                )}
              </div>
            ))
          ) : (
            <div>
              <ShieldCheck className="mint" />
              当前无活动告警
            </div>
          )
        ) : (
          rows.map((l) => (
            <div key={l.id}>
              <time>{clock(o, l.t)}</time>
              <span
                className={
                  'eventBadge ' +
                  (['alarm', 'disturbance'].includes(l.kind) ? 'amber' : l.kind === 'start' ? 'mint' : 'cyan')
                }
              >
                {
                  {
                    alarm: '告警',
                    disturbance: '扰动',
                    clear: '解除',
                    command: '指令',
                    device: '设备',
                    clock: '时钟',
                    control: '调节',
                    system: '系统',
                    start: '系统',
                    branch: '分支',
                    finish: '结束',
                  }[l.kind]
                }
              </span>
              <button onClick={() => (l.target === 'SYSTEM' ? open('limits') : select(l.target))}>
                {l.text}
              </button>
            </div>
          ))
        )}
        {chosen === 'events' && rows.length === 1 && o.t === 0 && (
          <div className="instruction">
            <time>{clock(o, 0)}</time>
            <span className="eventBadge cyan">提示</span>点击运行或按空格键，开始本次演练
          </div>
        )}
      </div>
      <IconButton title="全部告警与事件" onClick={() => open('ledger')}>
        <ArrowUpRight />
      </IconButton>
    </div>
  )
}
type FooterProps = {
  o: Live
  busy: boolean
  open: BaseProps['open']
  run: (op: string, data?: unknown) => void
  replay: boolean
  seek: (v: number) => void
  last: number
  branch: () => void
  replaying: boolean
  toggle: () => void
}
export function Footer({ o, busy, open, run, replay, seek, last, branch, replaying, toggle }: FooterProps) {
  const playing = o.phase === 'running',
    end = ['finished', 'truncated'].includes(o.phase)
  return (
    <footer>
      <div className="simClock">
        <span>
          <Timer />
          {replay ? '回放时刻' : '仿真时刻'}
          <i>{o.mode === 'exam' ? '考试' : o.parent ? '分支练习' : '练习'}</i>
        </span>
        <strong>{clock(o)}</strong>
      </div>
      {replay ? (
        <>
          <div className="playback">
            <button className="play" onClick={toggle} title={replaying ? '暂停回放' : '连续回放'}>
              {replaying ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
            </button>
            <input
              type="range"
              min="0"
              max={last}
              value={o.version}
              aria-label="回放版本"
              onChange={(e) => seek(e.target.valueAsNumber)}
            />
            <span>
              v{o.version} / {last}
            </span>
          </div>
          <button className="secondary" disabled={end || busy} onClick={branch}>
            <GitFork />
            从此练习
          </button>
          <button className="primary" onClick={() => open('report')}>
            查看报告
          </button>
        </>
      ) : (
        <>
          <div className="transport">
            <button
              className={'play ' + (playing ? 'playing' : '')}
              aria-label={playing ? '暂停' : '开始运行'}
              title="空格键切换运行状态"
              disabled={end || busy || (playing && !o.canPause)}
              onClick={toggle}
            >
              {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
            </button>
            <IconButton
              extra="stepBtn"
              title={'单步 +' + o.step + 's'}
              onClick={() => run('advance', { seconds: o.step })}
              disabled={end || busy || playing || !o.canStep}
            >
              <StepForward />
            </IconButton>
            <button
              className="skip"
              title={
                o.canWatch ? '值守至告警、扰动、指令回执或目标变化，最多 60 秒' : '推进30秒，保留中间事件'
              }
              onClick={() =>
                o.canWatch ? run('watch', { version: o.version }) : run('advance', { seconds: 30 })
              }
              disabled={end || busy || playing || !o.canStep}
            >
              {o.canWatch ? '值守' : '+30s'}
            </button>
            <div className="speeds">
              {o.speeds.map((x) => (
                <button
                  key={x}
                  title={x + ' 倍速'}
                  className={o.speed === x ? 'selected' : ''}
                  disabled={end || busy || !o.canRate}
                  onClick={() => run(playing ? 'resume' : 'pause', { speed: x })}
                >
                  {x}×
                </button>
              ))}
            </div>
          </div>
          <div className="phase">
            <i className={playing ? 'mint' : o.phase === 'exception' ? 'red' : 'amber'} />
            {busy
              ? '计算中'
              : end
                ? '已结束'
                : playing
                  ? '运行中'
                  : o.phase === 'exception'
                    ? '待复核'
                    : '已暂停'}
          </div>
          <button className="modelInfo" onClick={() => open('limits')}>
            <span>合成教学 · 准静态 AC</span>
            <small>
              {o.profile.buses.toLocaleString()} 母线 <i /> v{o.version}
            </small>
          </button>
          <div className="endButtons">
            <IconButton
              title="重置为新演练"
              disabled={o.mode === 'exam' || busy}
              onClick={() => open('reset')}
            >
              <RotateCcw />
            </IconButton>
            <button
              className={'end ' + (end ? 'primary' : 'secondary')}
              onClick={() => open(end ? 'report' : 'finish')}
              disabled={busy}
            >
              <Flag />
              {end ? '演练报告' : '结束演练'}
            </button>
          </div>
        </>
      )}
    </footer>
  )
}
