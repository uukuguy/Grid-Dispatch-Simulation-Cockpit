import { locale } from './i18n/locale'
import { display, matches } from './i18n/english'
import { useEffect, useRef, useState } from 'react'
import { ResultBanner } from './WinConditions'
import { ScoreDetails, safetyHint } from './ScoreDetails'
import {
  Activity,
  ArrowRight,
  Award,
  BookOpen,
  ChevronRight,
  Check,
  Clock3,
  Download,
  Flag,
  GitFork,
  History,
  MapPin,
  Play,
  Printer,
  ShieldCheck,
  Timer,
  TriangleAlert,
  X,
} from 'lucide-react'
import type { DialogProps } from './Dialogs'
import { Empty, Field, teacherRole } from './Dialogs'
import { Modal, Metric, Plot, IconButton, num, time, clock, nameOf } from './ui'
import type { Listing } from '../../engine/runtime'
import type { LogItem } from '../../engine/episode'
import type { Report, Finding, Verdict } from '../../engine/evaluation'
import { call, offline } from './client'
import { LocalFiles } from './LocalFiles'
import { priorityAlarms } from './ui'
import { tierNames } from '../../engine/difficulty'
import { Stars, Milestones } from './Milestones'
import './review.css'

const status: Record<string, string> = {
  running: '运行中',
  paused: '已暂停',
  finished: '已结束',
  truncated: '已到时',
  exception: '需复核',
}
export function Archive({ open, archive, o, busy, catalog }: DialogProps) {
  const [transferring, working] = useState(false)
  const [query, search] = useState('')
  const [filter, choose] = useState('all')
  const [rows, set] = useState<Listing[]>(),
    [err, fail] = useState('')
  useEffect(() => {
    void call<Listing[]>('list')
      .then(set)
      .catch((e) => fail(e.message))
  }, [])
  const visible = rows?.filter((e) => {
    const closed = ['truncated', 'finished'].includes(e.phase)
    return (
      (filter === 'all' || (filter === 'finished' ? closed : !closed)) &&
      matches(
        query,
        e.course,
        e.model,
        tierNames[e.tier ?? 'standard'],
        new Date(e.updated).toLocaleDateString(locale())
      )
    )
  })
  return (
    <Modal title="复盘档案" cls="records" kicker="SESSION ARCHIVE" close={() => open(null)} wide>
      {offline ? (
        <LocalFiles
          rows={rows ?? []}
          id={o.id}
          persistent={catalog.persistent}
          busy={busy || transferring}
          working={working}
          refresh={set}
        />
      ) : (
        <p>班次由训练服务保存。选择已结束的演练查看报告，或继续尚在进行的会话。</p>
      )}
      <div className="historyTools">
        <div role="group" aria-label="班次状态" className="radioSet">
          {(['all', 'open', 'finished'] as const).map((f, i) => (
            <button key={f} aria-pressed={filter === f} onClick={() => choose(f)}>
              {['全部班次', '未交班', '已交班'][i]}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={query}
          aria-label="查找班次"
          placeholder="查找任务、电网、难度或日期"
          onChange={(ev) => search(ev.currentTarget.value)}
        />
      </div>
      <div className="archive list">
        {visible?.map((e) => {
          const end = ['truncated', 'finished'].includes(e.phase)
          return (
            <button
              key={e.id}
              disabled={busy || transferring}
              data-shift={e.id}
              onClick={() => archive(e.id, end)}
            >
              <span className="archiveIcon">{end ? <Flag /> : e.parent ? <GitFork /> : <Timer />}</span>
              <div>
                <strong>
                  {e.course} {end && e.stars != null && <Stars value={e.stars} />}{' '}
                  {e.id === o.id && <small className="mint">当前</small>}
                </strong>
                <small>
                  {e.parent ? '分支 · ' : ''}
                  {e.model} ·{' '}
                  {e.mode === 'exam' ? '考试' : '练习 · ' + tierNames[e.tier ?? 'standard'] + '档'}
                </small>
              </div>
              <div>
                <b>
                  {time(e.time)} · {status[e.phase]}
                </b>
                <small>{new Date(e.updated).toLocaleString(locale(), { hour12: false })}</small>
              </div>
              <span>
                {end ? '查看报告' : '进入演练'} <ChevronRight />
              </span>
            </button>
          )
        })}
      </div>
      {!visible?.length && <Empty text={err || (rows?.length ? '没有匹配的班次' : '暂无存档')} />}
    </Modal>
  )
}
const actionStatus = { pending: '待执行', executed: '已生效', rejected: '已拒绝', failed: '执行失败' }
export function Ledger({ o, panel, open, select, order, readOnly }: DialogProps) {
  const [log, set] = useState<LogItem[]>([]),
    [err, fail] = useState('')
  useEffect(() => {
    let live = true
    call<LogItem[]>('events', o.id)
      .then((rows) => {
        if (live) set(rows.filter((l) => l.v <= o.meterVersion).reverse())
      })
      .catch((e) => fail(e.message))
    return () => {
      live = false
    }
  }, [o.id, o.meterVersion])
  const [tab, choose] = useState(panel === 'actions' ? 2 : 0)
  const visit = (id: string) => {
    open(null)
    select(id)
  }
  const rows = tab === 2 ? log.filter((l) => l.receipt) : log
  return (
    <Modal title="告警与事件" kicker={'LOG / ' + clock(o, o.measuredAt)} close={() => open(null)} wide>
      <div className="tabRow">
        {['活动告警', '全部事件', '操作回执'].map((k, n) => (
          <button key={n} className={tab === n ? 'active' : ''} onClick={() => choose(n)}>
            {k}
          </button>
        ))}
      </div>
      {err && <p className="red">{err}</p>}
      {tab === 0 ? (
        <div className="list">
          {priorityAlarms(o).map((a) => (
            <div key={a.id} className="record">
              <TriangleAlert className={a.level === 'critical' ? 'red' : 'amber'} />
              <div>
                <b>{a.text}</b>
                <small>
                  {clock(o, a.since)} · v{a.origin} · 已持续 {o.measuredAt - a.since}s
                </small>
              </div>
              <button onClick={() => visit(a.target)}>
                <MapPin />
                定位
              </button>
              <button
                className="secondary"
                disabled={readOnly || a.acked !== null}
                onClick={() => order({ kind: 'ack', target: a.id })}
              >
                {a.acked !== null ? '已确认' : '确认'}
              </button>
            </div>
          ))}
          {!o.alarms.length && <Empty text="当前没有活动告警" />}
        </div>
      ) : (
        <div className="list">
          {rows.map((l) => (
            <div className="record" key={l.id}>
              <time>
                {clock(o, l.t)}
                <small>v{l.v}</small>
              </time>
              <div>
                <b>{l.text}</b>
                {l.receipt && (
                  <small>
                    {actionStatus[l.receipt.status]} · {l.receipt.message}{' '}
                    {l.receipt.command.ticket && <span translate="no"> · {l.receipt.command.ticket}</span>} ·{' '}
                    {l.receipt.command.id.slice(0, 8)}
                  </small>
                )}
              </div>
              {l.target !== 'SYSTEM' && (
                <button onClick={() => visit(l.target)}>
                  <MapPin />
                  {l.target}
                </button>
              )}
            </div>
          ))}
          {!rows.length && <Empty text="暂无操作记录" />}
        </div>
      )}
    </Modal>
  )
}
export function downloadReport(r: Report) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(r, null, 2)], { type: 'application/json;charset=utf-8' })
  )
  const a = document.createElement('a')
  a.href = url
  a.download = display('潮境-') + display(r.course.title) + '-' + r.id.slice(0, 8) + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function FindingCard({ p, f }: { p: DialogProps & { report: Report }; f: Finding }) {
  const [reason, edit] = useState(''),
    [decision, decide] = useState<Verdict>('符合'),
    [show, toggle] = useState(false)
  const ticket =
    f.rule.condition === 'ticket' && f.command
      ? p.report.actions.find((a) => a.command.id === f.command)?.command
      : undefined
  async function review() {
    try {
      await call('review', p.o.id, { v: f.v, ruleId: f.rule.id, reason, decision })
      toggle(false)
      p.refresh()
    } catch (e) {
      p.notify((e as Error).message, 'error')
    }
  }
  return (
    <div className="finding">
      <div className="between">
        <b>
          {f.rule.id} · {f.rule.title}
        </b>
        <span className={f.verdict === '不符合' ? 'red' : f.verdict === '符合' ? 'mint' : 'muted'}>
          {f.attempt ? '尝试 · ' : ''}
          {f.verdict}
        </span>
      </div>
      <p>{f.rule.text}</p>
      <p>
        {ticket && locale() === 'en' ? (
          <span translate="no">
            Ticket {ticket.ticket.trim() || 'Missing'} · Reason {ticket.reason.trim() || 'Missing'}
          </span>
        ) : (
          f.evidence
        )}{' '}
        · {f.target} {f.command && ' · ' + f.command.slice(0, 8)}
      </p>
      <div className="between">
        <small>
          {f.rule.document} {f.rule.documentVersion} §{f.rule.clause} · {f.rule.severity}
        </small>
        <button onClick={() => p.seek(f.v)}>
          <Play />
          {time(f.t)} · v{f.v}
        </button>
      </div>
      {p.report.reviews
        .filter((a) => a.v === f.v && a.ruleId === f.rule.id)
        .map((r) => (
          <p key={r.at} className="cyan">
            教员复核 {r.decision} ·{' '}
            <span translate="no">
              {r.reason} · {r.reviewer}
            </span>{' '}
            · {r.at}
          </p>
        ))}
      {teacherRole(p) && (
        <button className="reviewBtn" onClick={() => toggle(!show)}>
          教员复核
        </button>
      )}
      {show && (
        <div className="formGrid">
          <select value={decision} onChange={(e) => decide(e.target.value as Verdict)}>
            {['符合', '不符合', '无法判定', '不适用'].map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
          <input
            value={reason}
            onChange={(e) => edit(e.target.value)}
            placeholder="复核理由"
            maxLength={200}
          />
          <button className="secondary" disabled={!reason.trim()} onClick={review}>
            保留原判并追加
          </button>
        </div>
      )}
    </div>
  )
}
function Effects({ actions, seek }: { actions: Report['actions']; seek: (version: number) => void }) {
  if (!actions.length) return <Empty text="本次演练没有已处理指令" />
  return (
    <>
      <p>
        选择任一时刻回放。读数也受负荷、外部扰动和控制器影响。机组、直流与 AGC 至多跟踪 15
        秒，遇到后续操作或扰动即停止。
      </p>
      <div className="effects">
        {actions.map((a) => {
          const snapshots: [string, typeof a.after][] = [
            ['操作前', a.before],
            ['回执时', a.after],
          ]
          if (a.followUp && a.followUp.state.v !== a.after.v) snapshots.push(['跟踪', a.followUp.state])
          return (
            <article key={a.version + '-' + a.command.id}>
              <div className="between">
                <b>{a.label}</b>
                <strong className={a.status === 'executed' ? 'mint' : 'amber'}>
                  {actionStatus[a.status]}
                </strong>
              </div>
              <p>
                <span translate="no">
                  {[a.command.ticket, a.command.reason, display(a.message)].filter(Boolean).join(' · ')}
                </span>
              </p>
              {a.followUp && (
                <div className="followPower">
                  相关设备实际功率{' '}
                  <b>
                    {num(a.followUp.pBefore)} → {num(a.followUp.pAfter)} MW
                  </b>
                </div>
              )}
              <div className="snapshotTable">
                <div className="snapValues">
                  <span>回放</span>
                  <span>最高负载率</span>
                  <span>失供 MW</span>
                  <span>备用 MW</span>
                  <span>外部交换 MW</span>
                </div>
                {snapshots.map(([caption, f]) => (
                  <button key={caption} className="snapValues" onClick={() => seek(f.v)}>
                    <span>
                      <Play size={13} />
                      {caption} · {time(f.t)} · v{f.v}
                    </span>
                    <span className={f.peak != null && f.peak > 100 ? 'amber' : ''}>{num(f.peak)}%</span>
                    <span>{num(f.unserved)}</span>
                    <span>{num(f.reserve)}</span>
                    <span>{num(f.external)}</span>
                  </button>
                ))}
              </div>
            </article>
          )
        })}
      </div>
    </>
  )
}
export function Results(p: DialogProps & { report: Report }) {
  const { report: r, seek, open } = p
  const [tab, choose] = useState(r.mission ? 5 : 0)
  const body = useRef<HTMLDivElement>(null)
  const m = r.metrics,
    known = r.coverage > 0
  const labels: [string, string] = ['00:00', time(r.elapsed)]
  const incidents = r.timeline.filter((e) => e.kind === 'disturbance' || e.kind === 'alarm')
  const first = incidents[0]
  const unseen = r.conditions.filter((f) => f.verdict === '无法判定').length
  const cards = [
    ['已建模安全', r.scores.safety, safetyHint(r)],
    [
      '教学合规',
      r.scores.compliance,
      '不符合 ' + r.conditions.filter((f) => f.verdict === '不符合').length + ' 项 · 待核 ' + unseen + ' 项',
    ],
    ['供电恢复', r.scores.recovery, m.worst ? '失供峰值 ' + num(m.worst) + ' MW' : '无已知失供'],
    [
      '处置效率',
      r.scores.efficiency,
      m.response == null
        ? r.scores.efficiency === 0
          ? '计分时限内无有效响应'
          : '无有效响应样本'
        : '首次响应 ' + m.response + ' s',
    ],
  ] as const
  return (
    <Modal
      title={r.course.title + ' · 演练报告'}
      kicker={'AFTER ACTION / ' + r.id.slice(0, 8)}
      close={() => open(null)}
      wide
      cls="report"
    >
      {r.mission && (
        <ResultBanner
          goal={r.mission}
          details={() => {
            choose(5)
            requestAnimationFrame(() => {
              body.current?.focus({ preventScroll: true })
              body.current?.scrollIntoView({ block: 'start' })
            })
          }}
        />
      )}
      <div className="between reportMeta">
        <span>
          {r.model.name} · {r.snapshot.name} · {time(r.elapsed)} {r.parent ? ' · 分支练习' : ''}
        </span>
        <span>
          {r.status} · 电气数据覆盖 {num(100 * r.coverage)}%
        </span>
      </div>
      <div className="scores">
        {cards.map(([title, n, hint]) => (
          <div key={title}>
            <span>{title}</span>
            <strong className={n === null ? 'muted' : n >= 90 ? 'mint' : n >= 60 ? 'amber' : 'red'}>
              {n === null ? '—' : n}
              {n !== null && title === '供电恢复' ? '%' : ''}
            </strong>
            <small>{hint}</small>
          </div>
        ))}
      </div>
      <ScoreDetails report={r} />
      <div className="tabRow">
        {(r.mission ? [5, 0, 1, 2, 3, 4] : [0, 1, 2, 3, 4]).map((i) => (
          <button
            key={i}
            aria-pressed={tab === i}
            className={tab === i ? 'active' : ''}
            onClick={() => choose(i)}
          >
            {['运行指标', '关键时间线', '规则证据', '改进与说明', '操作影响', '练习成果'][i]}
          </button>
        ))}
      </div>
      <div className="reportBody" ref={body} tabIndex={-1}>
        <section hidden={tab !== 0}>
          <div className="metrics four">
            <Metric
              label={m.unknownFrames ? '已知 ENS 下限' : '未供电量 ENS'}
              value={m.unknownFrames ? '≥ ' + num(m.knownEns, 3) : known ? num(m.ens, 3) : '—'}
              unit="MWh"
            />
            <Metric label="最高设备负载率" value={known ? num(m.peak) : '—'} unit="%" />
            <Metric label="重要负荷失供" value={m.criticalDuration} unit="s" />
            <Metric label="未知区间" value={m.unknownSeconds} unit="s" />
          </div>
          <div className="chartGrid">
            <div className="chartBlock">
              <h3>最高负载率 · %</h3>
              <Plot
                data={r.curve.map((t) => t.peak)}
                times={r.curve.map((t) => t.t)}
                labels={labels}
                color="var(--amber)"
                height={70}
                ticks
              />
            </div>
            <div className="chartBlock">
              <h3>失供负荷 · MW</h3>
              <Plot
                data={r.curve.map((t) => (t.unknown || !t.valid ? null : t.unserved))}
                times={r.curve.map((t) => t.t)}
                labels={labels}
                color="var(--cyan)"
                height={70}
                ticks
              />
            </div>
          </div>
          <p>
            已知初始及扰动新增失供 {num(m.initialLoss)} MW · 操作新增 {num(m.expanded)} MW · 重要负荷 ENS{' '}
            {num(m.importantEns, 3)} MWh。
          </p>
          {m.unknownFrames > 0 && (
            <p className="amber">
              {m.unknownFrames} 个状态缺少可靠电气量，累计 {m.unknownSeconds} 秒。安全、恢复与效率结论待复核。
            </p>
          )}
          <p>{r.note}。未触发、未建模或证据不足的分项不计满分。</p>
        </section>
        <section hidden={tab !== 1}>
          <div className="list timeline">
            {r.timeline.map((l) => (
              <button key={l.id} onClick={() => seek(l.v)}>
                <time>
                  {time(l.t)} · v{l.v}
                </time>
                <span>{l.text}</span>
                <small>
                  {l.v > 0 ? num(r.curve[l.v - 1].peak) + ' → ' : ''}
                  {num(r.curve[l.v].peak)}%
                </small>
                <Play />
              </button>
            ))}
          </div>
        </section>
        <section hidden={tab !== 2} className="findings">
          {r.conditions.map((f, i) => (
            <FindingCard key={i} p={p} f={f} />
          ))}
          {!r.conditions.length && <Empty text="未配置教学规则，无法判定" />}
        </section>
        <section hidden={tab !== 3}>
          <h3>建议</h3>
          <ol className="steps">
            {r.suggestions.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <p>
            模型 {r.modelVersion} · 快照 {r.snapshot.version} · 评分 {r.scoring.version} · {r.source}
          </p>
          <p>
            安全分从 100 分扣除持续时长的加权比例。热限、电压、交换、备用、失供的归一化时长分别为{' '}
            {r.scoring.thermalSeconds}、{r.scoring.voltageSeconds}、{r.scoring.exchangeSeconds}、
            {r.scoring.reserveSeconds}、{r.scoring.outageSeconds} 秒。热限与电压考虑越限幅度，未知区间不结分。
          </p>
          <p>
            教学合规每项有证据的违规扣 {r.scoring.rulePoints}{' '}
            分。恢复率按末态相对失供峰值计算。效率按首次告警至
            {r.scoring.version === 'training-S1' ? '首次执行响应' : '首次有效调度改变'}的时长线性递减，
            {r.scoring.responseSeconds} 秒归零。无总分。
          </p>
          <p className="amber">未评估项目 · {r.notAssessed.join('、')}</p>
        </section>
        <section hidden={tab !== 4}>
          <Effects actions={r.actions} seek={seek} />
        </section>
        {r.mission && (
          <section hidden={tab !== 5}>
            <Milestones goal={r.mission} seek={seek} />
          </section>
        )}
      </div>
      <div className="modalFoot">
        <button className="secondary" onClick={() => downloadReport(r)}>
          <Download />
          导出 JSON
        </button>
        <IconButton title="打印或另存 PDF" onClick={() => window.print()}>
          <Printer />
        </IconButton>
        {first && (
          <button className="secondary" onClick={() => seek(first.v)}>
            <MapPin />
            首个事件
          </button>
        )}
        {r.mission && (
          <button className="secondary" disabled={p.busy} onClick={() => p.branch(0)}>
            同题再练
          </button>
        )}
        <button className="primary" onClick={() => seek(0)}>
          <Play />
          整场回放
        </button>
      </div>
    </Modal>
  )
}
