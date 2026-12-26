import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal, preload } from 'react-dom'
import atlas from './art/atlas.webp'
import { sceneCard } from './sceneCards'
import { createRoot } from 'react-dom/client'
import {
  AlertTriangle,
  ChartNoAxesCombined,
  Check,
  ChevronRight,
  Info,
  PanelRight,
  Radio,
  Telescope,
  X,
} from 'lucide-react'
import '@fontsource/barlow/latin-500.css'
import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow/latin-700.css'
import '@fontsource/barlow-condensed/latin-600.css'
import '@fontsource/barlow-condensed/latin-700.css'
import './style.css'
import type { Live, Catalog, Listing } from '../../engine/runtime'
import { usePlans, ReviewPlans } from './Plans'
import type { Study } from '../../engine/planning'
import type { Command, Intent, Receipt } from '../../engine/commands'
import type { Report } from '../../engine/evaluation'
import type { Create, Director } from '../../engine/scenario'
import type { NetworkPage } from '../../engine/instruments'
import { call, subscribe, hosted, offline } from './client'
import GridMap from './Map'
import { deskContext, provinceIndex } from './province'
import { places } from './Territory'
import { Inspector } from './Inspector'
import { Header, Footer, Stats, type Notice } from './Hud'
import { time, num } from './ui'
import { MissionRibbon } from './WinConditions'
import { resultTitle, statusFor } from './missionStatus'
import './deck.css'
import './i18n/language.css'
import { display } from './i18n/english'
import { locale, useLocale } from './i18n/locale'
import { Brand, Modal, IconButton, type Panel, type View, splitId, prefix, nameOf, intentText } from './ui'
import { Dialogs } from './Dialogs'
import { sound } from './audio'

import { scopeKey, save, read, restoreWorkspace, resumeTarget, saveWorkspace, type Lens } from './progress'
const defaultOptions: Create = {
  model: 'union',
  snapshot: 'evening',
  mode: 'practice',
  course: 'intertie',
  seed: 20261224,
}
function showStartup(step: 2 | 3, status: string) {
  const boot = document.getElementById('appBoot')
  const message = document.getElementById('bootStatus')
  if (boot && message) {
    boot.dataset.step = String(step)
    message.textContent = display(status)
  }
}
function App() {
  useLocale()
  const [catalog, setCatalog] = useState<Catalog>()
  const [live, setLive] = useState<Live>(),
    [past, setPast] = useState<Live>()
  const [report, setReport] = useState<Report>()
  const [selected, setSelected] = useState('G2'),
    [area, setArea] = useState(''),
    [view, setView] = useState<View>('scene'),
    [reset, home] = useState(0)
  const [up, status] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const [libraryDesk, setLibraryDesk] = useState<string>()
  const [panel, setPanel] = useState<Panel>(null),
    [intent, setIntent] = useState<Intent>()
  const [zone, setZone] = useState('B2'),
    [group, setGroup] = useState(''),
    [focusedAsset, setFocusedAsset] = useState('')
  const [toast, say] = useState<{ msg: string; type: string }>(),
    noticeTimer = useRef(0)
  const [motion, setMotion] = useState(
    read('tide-motion') !== 'off' && !matchMedia('(prefers-reduced-motion: reduce)').matches
  )
  const [audio, setAudio] = useState(read('tide-audio') === 'on')
  const [replaying, setReplaying] = useState(false)
  const [filter, setFilter] = useState({ region: '', kv: '', flows: true, labels: true })
  const [mobile, setMobile] = useState(false)
  const [lens, remember] = useState<Lens>()
  const preferenceFailure = useRef(false)
  const latest = useRef<Live | undefined>(undefined),
    audioEnabled = useRef(audio),
    requested = useRef(0)
  audioEnabled.current = audio
  const notify: Notice = (msg, type = 'normal') => {
    clearTimeout(noticeTimer.current)
    say({ msg, type })
    noticeTimer.current = window.setTimeout(() => say(undefined), 3600)
  }
  function accept(next: Live) {
    if (latest.current && next.id === latest.current.id && latest.current.version > next.version) return
    const prior = latest.current
    if (prior?.id === next.id) {
      if (
        next.alarms.some((a) => a.acked === null && !prior.alarms.some((b) => b.id === a.id)) &&
        audioEnabled.current
      )
        sound('alarm')
      if (next.phase === 'truncated' && prior.phase !== next.phase) {
        if (audioEnabled.current) sound('end')
        notify(
          next.mission
            ? resultTitle(next.mission) + ' · ' + next.mission.stars + ' / 3 ★'
            : '本班到时 · 可查看演练报告',
          next.mission && next.mission.stars < 3 ? 'normal' : 'ok'
        )
      } else if (
        next.mission &&
        prior.mission &&
        statusFor(next.mission).locked &&
        !statusFor(prior.mission).locked
      ) {
        notify('本局已无法通关 · ' + statusFor(next.mission).reasons[0].text)
      } else if (next.mission?.items[1].done && !prior.mission?.items[1].done) {
        if (audioEnabled.current) sound('start')
        notify('已连续复稳 ' + next.mission.required + ' 秒 · 继续监视至交班', 'ok')
      }
      const goal = next.mission
      if (
        goal &&
        prior.mission &&
        next.phase !== 'truncated' &&
        next.phase !== 'finished' &&
        !goal.items[1].done
      ) {
        const prev = prior.mission.progress
        const passed = goal.progress.list.filter(
          (p, i) => p.anchor && !prev.list[i]?.anchor && p.id.startsWith('criterion-')
        )
        const lost = goal.progress.list.find((p, i) => p.anchor && !p.live && prev.list[i]?.live)
        if (lost) notify('需重新核实 · ' + lost.title)
        else if (passed.length)
          notify(
            '达成 ' +
              goal.progress.reached +
              '/' +
              goal.progress.list.length +
              ' · ' +
              passed[0].title +
              (passed.length > 1 ? ' 等 ' + passed.length + ' 项' : ''),
            'ok'
          )
      }
      const r = next.receipts.find(
        (r) =>
          ['failed', 'executed'].includes(r.status) &&
          r.version > prior.version &&
          r.command.intent.kind !== 'ack'
      )
      if (r)
        notify(
          (r.status === 'failed' ? '执行失败 · ' : '已生效 · ') +
            intentText(next, r.command.intent) +
            (r.status === 'failed' ? ' / ' + r.message : ''),
          r.status === 'failed' ? 'error' : 'ok'
        )
    }
    latest.current = next
    setLive(next)
  }
  function enter(next: Live, initial?: View, actor = catalog?.actor.id) {
    const saved = actor ? restoreWorkspace(scopeKey(actor, offline), next) : undefined
    plans.reset(saved?.plans)
    remember(saved?.lens)
    accept(next)
    setPast(undefined)
    setReport(undefined)
    setReplaying(false)
    const lead = next.authority?.lead
    const national = next.areas.length > 0 && (!lead || lead === 'N')
    const region = next.authority?.prefix ?? ''
    const defaultAsset: Record<string, string> = {
      northbound: 'D23',
      loop: 'X62',
      cascade: 'G3',
      lull: 'G3',
      downtown: 'B7',
      process: 'B8',
      island: 'B12',
      pass: 'L49',
      storage: 'G1',
    }
    setView(
      saved?.view ??
        (national
          ? initial === 'all'
            ? 'all'
            : 'national'
          : (initial ?? (next.profile.id === 'lab' ? 'wiring' : 'scene')))
    )
    const incident =
      (next.mission?.budget || next.mission?.training.tier === 'guided') &&
      next.alarms.find((a) => a.acked === null && /^(trip|derate):/.test(a.id))
    setSelected(
      saved?.selected ??
        (incident ? incident.target : region + (defaultAsset[next.course.id] ?? (national ? 'D10' : 'G2')))
    )
    setArea(saved?.area ?? region)
    setLibraryDesk(undefined)
    setMobile(false)
    home((v) => v + 1)
    setPanel(null)
    setFilter(saved?.filter ?? { region: '', kv: '', flows: true, labels: true })
  }
  useLayoutEffect(() => {
    if (live || error) document.getElementById('appBoot')?.remove()
  }, [!!live, !!error])
  useEffect(() => {
    showStartup(2, offline ? '正在启动本地仿真引擎' : '正在连接训练服务')
    void (async () => {
      try {
        const c = await call<Catalog>('models')
        setCatalog(c)
        const list = await call<Listing[]>('list')
        const last = resumeTarget(list, c.actor.id, offline)
        // Overlap the first national solve with its terrain download. A returning province needs no atlas.
        showStartup(3, last ? '正在恢复上次演练' : '正在计算 50,000 母线初始潮流')
        if (hosted && !last) {
          preload(sceneCard('union'), { as: 'image', fetchPriority: 'high' })
          preload(atlas, { as: 'image', fetchPriority: 'low' })
        }
        let res = last
          ? await call<Live>('observation', last.id)
          : await call<Live>('new', undefined, { options: defaultOptions })
        if (res.mode === 'practice' && res.phase === 'running' && res.canPause)
          res = await call<Live>('pause', res.id, {})
        enter(res, undefined, c.actor.id)
        // A shared link opens the picker once. It never starts or replaces a shift.
        const link = new URL(location.href)
        if (hosted && res.mode === 'practice' && link.searchParams.get('view') === 'emergency') {
          setPanel('emergency')
          link.searchParams.delete('view')
          window.history.replaceState(window.history.state, '', link)
        }
        if (!c.persistent) notify('临时练习 · 请在复盘档案下载备份，关闭页面后记录会丢失', 'error')
        else if (last)
          notify(
            '已恢复 · ' +
              res.authority.label +
              ' · ' +
              res.course.title +
              ' · ' +
              (res.phase === 'paused' ? '已暂停' : '查看记录'),
            'ok'
          )
      } catch (e) {
        setError((e as Error).message)
      }
    })()
  }, [])
  useEffect(() => {
    if (live)
      return subscribe(
        live.id,
        (next) => {
          if (latest.current?.id === next.id) accept(next)
        },
        status
      )
  }, [live?.id])
  const o = past ?? live
  const ended = !!o && ['finished', 'truncated'].includes(o.phase),
    readOnly = ended || !!past || busy || !up
  const plans = usePlans(o, !!past || ended || !up || o?.phase === 'exception', () => run('pause'))
  useLayoutEffect(() => {
    if (!catalog || !live || past) return
    const key = scopeKey(catalog.actor.id, offline)
    const pointer = save(key, live.id)
    const stored =
      live.mode !== 'practice' ||
      saveWorkspace(key, live.id, {
        area,
        view,
        selected,
        filter,
        lens,
        plans: {
          single: plans.single,
          lane: plans.lane,
          steps: [plans.lanes[0].steps, plans.lanes[1].steps],
        },
      })
    if ((!pointer || !stored) && !preferenceFailure.current) {
      preferenceFailure.current = true
      notify('浏览器未能保存视角与草案，请检查本地存储权限和可用空间', 'error')
    }
  }, [catalog, live?.id, past, area, view, selected, filter, lens, plans.single, plans.lane, plans.lanes])
  useEffect(() => {
    let pausing = false
    const suspend = () => {
      const current = latest.current
      if (
        pausing ||
        !current ||
        current.mode !== 'practice' ||
        current.phase !== 'running' ||
        !current.canPause
      )
        return
      pausing = true
      void call<Live>('pause', current.id, {})
        .then((next) => {
          if (latest.current?.id === next.id) accept(next)
        })
        .catch(() => notify('切到后台时未能暂停，请核对最新进度', 'error'))
        .finally(() => {
          pausing = false
        })
    }
    const onVisibility = () => {
      if (document.hidden) suspend()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', suspend)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', suspend)
    }
  }, [])
  function open(p: Panel) {
    if (
      (p === 'waves' ||
        p === 'library' ||
        p === 'quick' ||
        p === 'guide' ||
        p === 'archive' ||
        p === 'finish') &&
      !past &&
      live?.phase === 'running' &&
      live.canPause
    )
      run('pause')
    if (p) setReplaying(false)
    if (p === 'report' && !report && live) {
      void getReport(live)
      return
    }
    setLibraryDesk(undefined)
    setPanel(p)
  }
  function showGeography(id: string) {
    const national = /^(X|D)\d/.test(id)
    if (!national) setArea(prefix(id))
    setView(national ? 'national' : 'scene')
    setFilter({ ...filter, kv: '', region: '' })
    setSelected(id)
    setMobile(false)
    home((v) => v + 1)
    open(null)
  }
  function showProvince(index: number) {
    if (!o?.areas[index]) return
    const context = deskContext(o, index)
    showGeography(context.target)
    if (audio) sound('tap')
  }
  function provinceTask(index: number) {
    if (!o?.areas[index] || past || (o.mode === 'exam' && !ended)) return
    open('library')
    setLibraryDesk(places[o.areas[index].name].model)
    setMobile(false)
  }
  function select(raw: string, focus = true) {
    if (!o) return
    if (raw === 'AGC') {
      open('agc')
      return
    }
    if (raw === 'SYSTEM') {
      open('limits')
      return
    }
    const id = raw.split(':')[0]
    const feeder = id.match(/^(?:F|T)?((?:A\d-)?B\d+)D(\d+)/)
    const device = o.network.edges.find((e) => e.id === id)
    if (
      !feeder &&
      !device &&
      !o.units.some((u) => u.id === id) &&
      !o.network.buses.some((b) => b.id === id) &&
      !o.dc.some((d) => d.id === id) &&
      !o.sections.some((s) => s.id === id)
    ) {
      return
    }
    if (view === 'all') {
      const root = feeder?.[1] ?? id
      if (!/^(D\d|X|TU|U\d)/.test(root)) setArea(prefix(root))
      else if (/^T?U\d/.test(root)) setArea(root.endsWith('0') ? '' : 'A' + root.slice(-1) + '-')
      if (focus) {
        if (filter.kv || filter.region) setFilter({ ...filter, kv: '', region: '' })
        home((v) => v + 1)
      }
    } else if (feeder) {
      net(feeder[1], feeder[1] + 'D' + feeder[2], id)
      return
    } else if (focus) {
      if (o.areas.length && /^(D\d|X|TU|U\d|WEST$|EAST$)/.test(id)) {
        setView('national')
        const hub = id.match(/^T?U(\d)$/)?.[1]
        if (hub) setArea(hub === '0' ? '' : 'A' + hub + '-')
      } else {
        if (view === 'national') setView('scene')
        setArea(prefix(id))
      }
    }
    setSelected(id)
    if (plans.active) plans.edit(true)
    setMobile(false)
    if (audio) sound('tap')
  }
  function changeView(next: View) {
    if (!o || next === view) return
    if (next === 'all' || view === 'all') setFilter({ ...filter, region: '', kv: '' })
    if (o.areas.length) {
      if (next === 'national') {
        const i = provinceIndex(o, selected)
        if (i >= 0) setSelected('TU' + i)
      } else if ((next === 'scene' || next === 'wiring') && (view === 'all' || view === 'national')) {
        // Wide-area views never infer a province from a stale focus.
        open('provinces')
        return
      }
    } else if (view === 'all' && (selected.includes('D0') || o.sections.some((s) => s.id === selected))) {
      setSelected('G2')
    }
    setView(next)
    setMobile(false)
  }
  function net(zone: string, group = '', asset = '') {
    setFocusedAsset(asset)
    setGroup(group)
    setZone(zone)
    open('net')
  }
  async function work(fn: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      notify((e as Error).message, 'error')
      if (audio) sound('fail')
    } finally {
      setBusy(false)
    }
  }
  async function getReport(state: Live, fromArchive = false) {
    try {
      const r = await call<Report>('evaluation', state.id)
      // Keep the current dialog visible during the worker / service round trip.
      // Switch the archived session and its report in a single React commit.
      if (fromArchive) enter(state)
      setReport(r)
      setPanel('report')
    } catch (e) {
      setPanel((p) => (p === 'finish' ? null : p))
      notify((e as Error).message, 'error')
    }
  }
  function run(op: string, data?: unknown) {
    if (!live) return
    void work(async () => {
      const res = await call<Live>(op, live.id, data)
      accept(res)
      if (op === 'finish') {
        if (audio) sound('end')
        await getReport(res)
      } else if (audio) sound(op === 'resume' ? 'start' : 'tap')
    })
  }
  function toggle() {
    if (past) {
      if (past.version === live?.version) void seek(0)
      setReplaying(!replaying)
      return
    }
    if (!live || readOnly || (live.phase === 'running' && !live.canPause)) return
    run(live.phase === 'running' ? 'pause' : 'resume')
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        panel ||
        plans.reviewing ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        (e.target as Element)?.matches('input,textarea,select,[contenteditable]')
      )
        return
      if (e.code === 'Space') {
        e.preventDefault()
        if (!e.repeat) toggle()
      }
      if (e.code === 'KeyG' && !e.repeat)
        changeView(view === 'all' ? (o?.areas.length ? 'national' : 'scene') : 'all')
      if (e.code === 'KeyO' && !e.repeat) open('waves')
      if (e.code === 'KeyC' && !e.repeat) open('dispatch')
      if (e.key === '/') {
        e.preventDefault()
        open('search')
      }
      if (e.key === 'Escape') {
        if (mobile) setMobile(false)
        else plans.edit(false)
      }
      if (e.key === '.' && o?.phase === 'paused' && o.canStep && !past) run('advance', { seconds: o.step })
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  async function seek(v: number, ref = live) {
    if (!ref) return
    const seq = ++requested.current
    try {
      const frame = await call<Live>('replay', ref.id, { v })
      if (seq !== requested.current) return
      setPast(frame)
      setPanel(null)
      if (frame.version === ref.version) setReplaying(false)
    } catch (e) {
      notify((e as Error).message, 'error')
      setReplaying(false)
    }
  }
  useEffect(() => {
    if (!past || !replaying || !live) return
    if (past.version >= live.version) {
      setReplaying(false)
      return
    }
    const h = setTimeout(() => void seek(past.version + 1), 550)
    return () => clearTimeout(h)
  }, [past, replaying])
  function start(options: Create, director?: Director, initial?: View) {
    if (!live) return
    void work(async () => {
      if (live.phase === 'running' && live.canPause) await call('pause', live.id, {})
      const next = await call<Live>('new', undefined, { options, director })
      enter(next, initial)
      if (next.mission?.budget || (next.mission?.training.tier === 'guided' && next.t > 0)) {
        plans.direct(false)
        notify('已接管 · ' + next.course.title + ' · 仿真暂停，等待决策', 'ok')
      } else notify('演练已载入 · ' + next.profile.name, 'ok')
      if (audio) sound('start')
    })
  }
  function archive(id: string, finished: boolean) {
    void work(async () => {
      if (live?.phase === 'running' && live.canPause) await call('pause', live.id, {})
      let res = await call<Live>('observation', id)
      if (res.mode === 'practice' && res.phase === 'running' && res.canPause)
        res = await call<Live>('pause', res.id, {})
      if (finished) await getReport(res, true)
      else enter(res)
    })
  }
  function study() {
    if (!o || !plans.active || readOnly || !o.canStudy || !plans.draft.steps.length) return
    void work(async () => {
      const base = o.phase === 'running' ? await call<Live>('pause', o.id, {}) : o
      if (base !== o) accept(base)
      try {
        const result = await call<Study>('study', base.id, {
          version: base.version,
          steps: plans.draft.steps,
        })
        if (latest.current?.id !== base.id || latest.current?.version !== base.version)
          throw Error('工况已更新，请重新推演')
        plans.result(result)
        if (audio) sound('start')
      } catch (e) {
        plans.result((e as Error).message)
        notify((e as Error).message, 'error')
      }
    })
  }
  function issue(i: Intent) {
    if (readOnly) return
    setIntent(i)
    if (live?.phase === 'running' && live.canPause) run('pause')
    open('confirm')
  }
  function order(i: Intent) {
    if (readOnly) return
    if (i.kind === 'ack') {
      void send(i, '', '', false)
      return
    }
    if (plans.active) {
      if (!plans.stage(i)) {
        notify('每套方案可拟 4 条指令，请先调整顺序或移除一条', 'error')
        return
      }
      setPanel(null)
      setMobile(false)
      if (live?.phase === 'running' && live.canPause) run('pause')
      if (audio) sound('tap')
    } else issue(i)
  }
  async function send(i: Intent, ticket: string, reason: string, advance: boolean) {
    if (!live) return
    return work(async () => {
      const cmd: Command = {
        id: crypto.randomUUID(),
        version: latest.current!.version,
        intent: i,
        reason,
        ticket,
      }
      let result: { observation: Live; receipt: Receipt }
      try {
        result = await call('actions', live.id, cmd)
      } catch (e) {
        if (!(e instanceof TypeError)) throw e
        result = await call('actions', live.id, cmd)
      }
      const { observation: next, receipt: r } = result
      accept(next)
      if (r.status === 'rejected' || r.status === 'failed') throw Error(r.message)
      plans.consumed(i)
      setPanel(null)
      if (audio) sound('send')
      if (r.status === 'pending') {
        notify('已受理 · ' + (r.due! - r.at) + ' 秒后执行')
        if (advance && next.phase === 'paused' && next.canStep) {
          const res = await call<Live>('advance', live.id, { seconds: r.due! - r.at })
          accept(res)
        }
      } else notify(r.message, 'ok')
    })
  }
  function branch(v: number) {
    if (!live) return
    void work(async () => {
      const next = await call<Live>('branch', live.id, { v })
      if (live.phase === 'running' && live.canPause) await call('pause', live.id, {})
      enter(next)
      notify('已创建独立练习分支 · 原始记录保留', 'ok')
    })
  }
  if (!catalog || !o || !live)
    return error ? (
      <div className="loading" role="alert">
        <Brand />
        <strong>{error}</strong>
        <button className="primary" onClick={() => location.reload()}>
          重新连接
        </button>
      </div>
    ) : null
  const shared = { o, catalog, open, notify }
  function toggleAudio() {
    if (!audio) sound('tap')
    setAudio(!audio)
    save('tide-audio', audio ? 'off' : 'on')
  }
  const notice = toast &&
    (toast.type === 'error' || !['report', 'guide', 'finish'].includes(panel ?? '')) && (
      <div className={'toast ' + toast.type} role="status">
        {toast.type === 'error' ? <AlertTriangle /> : toast.type === 'ok' ? <Check /> : <Info />}
        {toast.msg}
      </div>
    )
  const modal = panel && document.querySelector('dialog[open]')
  const covered = !!panel || plans.reviewing
  return (
    <div
      className={'app ' + (motion ? '' : 'quiet ') + (past ? 'past ' : '') + (mobile ? 'mobileOpen' : '')}
      data-covered={covered || undefined}
    >
      <Header
        {...shared}
        up={up}
        audio={audio}
        toggleAudio={toggleAudio}
        replay={!!past}
        leave={() => {
          requested.current++
          setReplaying(false)
          setPast(undefined)
        }}
      />
      <main>
        <div className="field">
          <div className="board">
            <GridMap
              key={o.id}
              {...{
                o,
                lens,
                remember: past ? undefined : remember,
                view,
                setView: changeView,
                showProvince,
                area,
                setArea,
                selected,
                select,
                open,
                motionOn: motion && !covered,
                projection: plans.projection,
                hideProjection: () => plans.show(false),
                redispatch:
                  plans.canPair && !readOnly
                    ? {
                        ids: plans.units.map((u) => u.id),
                        pair: plans.pair,
                        couple: (from: string, to: string) => {
                          plans.couple(from, to)
                          setMobile(false)
                          if (audio) sound('tap')
                        },
                      }
                    : undefined,
                filter,
                setFilter,
                reset,
              }}
            />
            <Stats
              o={o}
              open={open}
              province={
                o.areas.length > 0 && (view === 'scene' || view === 'wiring')
                  ? Number(area[1] ?? '0')
                  : undefined
              }
            />
            {!up && <div className="networkIssue">连接中断 · 保留 v{o.version}，正在获取完整快照</div>}
            {busy && <div className="loadingBar" />}
            {notice && !modal && <div className="feedback">{notice}</div>}
            {o.phase === 'paused' && o.canStep && !past && (
              <button
                className="pocketStep"
                aria-label={
                  locale() === 'en'
                    ? o.canWatch
                      ? 'Watch until the next change'
                      : 'Advance 30 seconds'
                    : undefined
                }
                disabled={readOnly}
                onClick={() =>
                  o.canWatch ? run('watch', { version: o.version }) : run('advance', { seconds: 30 })
                }
              >
                {o.canWatch ? '值守至变化' : '推进 30 秒'}
              </button>
            )}
          </div>
          {o.mission && <MissionRibbon goal={o.mission} open={open} objective={o.course.goal} />}
        </div>
        {mobile && (
          <button aria-label="关闭设备栏" className="mobileCover" onClick={() => setMobile(false)} />
        )}
        {mobile && (
          <button className="closeSide" aria-label="收起设备属性" onClick={() => setMobile(false)}>
            <X />
          </button>
        )}
        <Inspector
          plans={plans}
          busy={busy}
          study={study}
          issue={issue}
          showDevice={() => setMobile(true)}
          {...{
            o,
            selected,
            select,
            open,
            readOnly,
            order,
            net,
            area,
            view,
            showProvince,
            provinceTask,
            replay: !!past,
          }}
        />
      </main>
      <Footer
        {...{
          o,
          busy,
          open,
          run,
          replay: !!past,
          seek: (v) => {
            setReplaying(false)
            void seek(v)
          },
          last: live.version,
          branch: () => branch(o.version),
          replaying,
          toggle,
        }}
      />
      {plans.reviewing && !panel && <ReviewPlans {...{ o, plans, busy, open, select, study, issue }} />}
      {panel && (
        <Dialogs
          drafting={plans.active}
          {...shared}
          {...{
            panel,
            view,
            area,
            showGeography,
            showProvince,
            provinceTask,
            libraryDesk,
            busy,
            selected,
            readOnly,
            start,
            archive,
            run,
            send,
            order,
            select,
            net,
            zone,
            group,
            focusedAsset,
            branch,
            seek,
            report,
            intent,
            filter,
            setFilter,
            audio,
            toggleAudio,
            motion,
            setMotion: (x: boolean) => {
              setMotion(x)
              save('tide-motion', x ? 'on' : 'off')
            },
            refresh: () => getReport(live),
            replay: !!past,
            home: () => home((v) => v + 1),
          }}
        />
      )}
      {notice && modal && createPortal(notice, modal)}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
