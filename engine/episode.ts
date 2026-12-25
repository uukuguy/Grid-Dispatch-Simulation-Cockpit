import { publicProfile } from './model'
import { canDispatch } from './authority'
import { Grid, type Group } from './model'
import { ACSolver, initialPhysical, SUPPLIED, type PowerResult } from './power'
import { meters, page, interlocked, type Meter, type Warning } from './instruments'
import {
  generate,
  interpolate,
  validateEvent,
  type Disturbance,
  type Scenario,
  type Create,
} from './scenario'
import {
  allocate,
  CommandSchema,
  delay,
  describe,
  ended,
  validate,
  type State,
  type Command,
  type Receipt,
  type Intent,
} from './commands'

export type LogItem = {
  id: string
  v: number
  t: number
  kind:
    | 'start'
    | 'clock'
    | 'device'
    | 'disturbance'
    | 'alarm'
    | 'clear'
    | 'system'
    | 'command'
    | 'control'
    | 'finish'
    | 'branch'
  text: string
  target: string
  parent?: string
  receipt?: Receipt
}
// A schedule is a private instructor input, separate from the visible event
// emitted at the actual disturbance time. Never include it in a learner DTO.
export type Frame = { s: State; m: Meter; log: LogItem[]; scheduled?: Disturbance[] }
export type Archive = {
  id: string
  scenario: Scenario
  frames: Frame[]
  parent?: { id: string; version: number }
}
const clone = <T>(x: T): T => structuredClone(x)
const head = <T>(array: T[]) => array[array.length - 1]
const ramp = (from: number, to: number, max: number) =>
  from + Math.sign(to - from) * Math.min(Math.abs(to - from), max)
const near = (x: number, y: number) => Math.abs(x - y) < 1e-6
function makeState(grid: Grid, sc: Scenario): State {
  const weights = Object.fromEntries(
    grid.model.generators.map((u) => [u.id, canDispatch(sc.authority, u.id) ? u.weight : 0])
  )
  const physical = { ...initialPhysical(grid), locked: {}, missing: {} }
  const mw = grid.model.generators.reduce((sum, u) => sum + (weights[u.id] ? physical.units[u.id].p : 0), 0)
  return {
    t: 0,
    v: -1,
    speed: sc.config.speed,
    phase: 'paused',
    physical,
    alarms: [],
    pending: [],
    loadScale: 1,
    injected: [],
    cursor: 0,
    weather: { temp: sc.weather[0][1], wind: sc.weather[0][2] },
    timers: {},
    lastEvent: '',
    controlAt: 0,
    agc: { enabled: false, mw, weights, shortfall: 0, tracking: null },
  }
}
export class Episode {
  readonly grid: Grid
  readonly solver: ACSolver
  readonly frames: Frame[] = []
  readonly receipts = new Map<string, Receipt>()
  readonly scenario: Scenario
  readonly id: string
  parent?: Archive['parent']
  s: State
  result: PowerResult
  constructor(
    sc: Scenario,
    id: string = crypto.randomUUID(),
    history: Frame[] = [],
    parent?: Archive['parent']
  ) {
    this.id = id
    this.scenario = sc
    this.parent = parent
    this.grid = new Grid(sc.profile, sc.model, sc.initial)
    this.solver = new ACSolver(this.grid, sc.config.solver)
    this.s = history.length ? clone(head(history).s) : makeState(this.grid, sc)
    this.result = this.solver.solve(this.s.physical)
    if (history.length) {
      this.frames = history.slice()
      for (const f of history)
        for (const l of f.log) if (l.receipt) this.receipts.set(l.receipt.command.id, l.receipt)
    } else {
      if (!this.result.valid) throw Error('初态求解失败 · ' + this.result.error)
      this.mark('start', '初始潮流计算完成 · ' + sc.profile.name, 'SYSTEM', true)
    }
  }
  get current() {
    return head(this.frames)
  }
  get end() {
    return ended(this.s)
  }
  get exam() {
    return this.scenario.opts.mode === 'exam'
  }
  get canWatch() {
    return (
      !this.exam &&
      !this.scenario.latency &&
      (['合成应急挑战', '自主编排'].includes(this.scenario.source) ||
        (this.scenario.training?.tier ?? 'standard') !== 'standard')
    )
  }
  get canPause() {
    return !this.exam || this.scenario.config.exam.allowPause
  }
  private mark(
    kind: LogItem['kind'],
    text: string,
    target = 'SYSTEM',
    fresh = false,
    receipt?: Receipt,
    parent?: string
  ) {
    const s = this.s
    s.v++
    const m = fresh ? meters(this.grid, s.physical, this.result, this.scenario.config) : this.current.m
    const id = this.id + ':' + s.v
    if (receipt) {
      receipt.eventId = id
      receipt.version = s.v
      this.receipts.set(receipt.command.id, receipt)
    }
    const log: LogItem[] = text ? [{ id, v: s.v, t: s.t, kind, text, target, parent, receipt }] : []
    if (text) s.lastEvent = id
    const active: Warning[] = m.warnings.slice()
    if (s.agc.enabled && Math.abs(s.agc.shortfall) > 1e-5)
      active.push({
        id: 'agc',
        level: 'warning',
        target: 'AGC',
        text: '简化 AGC 调节不足 · ' + s.agc.shortfall.toFixed(1) + ' MW',
      })
    const old = new Map(s.alarms.map((a) => [a.id, a]))
    s.alarms = active.map((a) => {
      const prev = old.get(a.id)
      old.delete(a.id)
      if (!prev || prev.level !== a.level)
        log.push({
          id: id + ':' + a.id,
          v: s.v,
          t: s.t,
          kind: 'alarm',
          text: a.text,
          target: a.target,
          parent: id,
        })
      return { ...a, acked: prev?.acked ?? null, since: prev?.since ?? s.t, origin: prev?.origin ?? s.v }
    })
    for (const a of old.values())
      log.push({
        id: id + ':clear:' + a.id,
        v: s.v,
        t: s.t,
        kind: 'clear',
        text: '解除 · ' + a.text,
        target: a.target,
        parent: id,
      })
    if (!m.summary.valid && !this.end) s.phase = 'exception'
    if (fresh) {
      const next: Record<string, number> = {}
      for (const w of active)
        if (w.id.startsWith('heat:') && w.level === 'critical' && this.grid.edge(w.target)?.kind === 'line')
          next[w.target] = s.timers[w.target] ?? s.t
      s.timers = next
    }
    this.frames.push({ s: clone(s), m, log: clone(log) })
  }
  private recalc(...args: [LogItem['kind'], string, string, Receipt?, string?]) {
    this.result = this.solver.solve(this.s.physical)
    this.mark(args[0], args[1], args[2], true, args[3], args[4])
  }
  command(input: Command, actor = '本地学员', wall = new Date().toISOString()) {
    const c = CommandSchema.parse(input)
    const prior = this.receipts.get(c.id)
    if (prior) {
      if (JSON.stringify(prior.command) !== JSON.stringify(c)) throw Error('同一命令 ID 不能复用为其他指令')
      return prior
    }
    if (this.end) throw Error('演练已结束')
    const s = this.s,
      i = c.intent,
      msg = validate(this.grid, this.scenario, s, this.result, c)
    const receipt: Receipt = {
      command: c,
      actor,
      wall,
      at: s.t,
      due: null,
      effective: null,
      status: msg ? 'rejected' : 'pending',
      message: msg,
      version: s.v,
      eventId: '',
    }
    const desc = describe(this.grid, i)
    if (msg) this.mark('command', '拒绝 · ' + desc + ' / ' + msg, i.target, false, receipt)
    else {
      const wait = delay(this.grid, this.scenario.config, i)
      receipt.due = s.t + wait
      if (wait) {
        receipt.message = '指令已受理，等待设备响应'
        s.pending.push(receipt)
        this.mark('command', '受理 · ' + desc, i.target, false, receipt)
      } else {
        this.execute(receipt)
        // Immediate actions have no pending phase. Return the same receipt
        // that idempotent retries and the evidence log will see.
        return this.receipts.get(c.id)!
      }
    }
    return receipt
  }
  private execute(original: Receipt) {
    const s = this.s,
      p = s.physical
    const a = { ...original },
      i = a.command.intent,
      k = i.target
    const msg = validate(this.grid, this.scenario, s, this.result, a.command, true)
    const ref = original.eventId || undefined
    const desc = describe(this.grid, i)
    if (msg) {
      a.status = 'failed'
      a.message = msg
      this.mark('command', '执行失败 · ' + desc + ' / ' + msg, k, false, a, ref)
      return
    }
    a.effective = s.t
    a.status = 'executed'
    a.message = '已执行'
    if (i.kind === 'switch') p.opened[k] = !i.closed
    if (i.kind === 'voltage') {
      p.units[k].voltageTarget = i.pu
      a.message = '电压目标已生效，请核对实测电压和无功限幅'
    }
    if (i.kind === 'generator' || i.kind === 'dc') {
      const d = i.kind === 'generator' ? p.units[k] : p.dc[k]
      d.target = i.mw
      a.message = '目标已生效，实际出力按爬坡率跟踪'
    }
    if (i.kind === 'agc') {
      s.agc = { enabled: i.enabled, weights: i.weights, mw: i.mw, tracking: null, shortfall: 0 }
      allocate(this.grid, s, this.result)
    }
    if (i.kind === 'ack') {
      const alarm = s.alarms.find((a) => a.id === k)!
      alarm.acked = s.t
      a.message = '已确认 · ' + alarm.text
      this.mark('command', a.message, alarm.target, false, a, ref)
    } else this.recalc('device', '生效 · ' + desc, k, a, ref)
  }
  private trackLoad(at: number) {
    const { initial, curve, authority } = this.scenario,
      p = this.s.physical
    const factor = initial.factor * interpolate(curve, at) * this.s.loadScale
    const area = authority?.joint && this.grid.model.areas.find((a) => a.id === authority.lead)
    if (area) {
      // In a provincial exercise the other seven areas keep their snapshot loads.
      // Power exchanges and losses still come from the single coupled AC solve.
      p.factor = initial.factor
      p.localFactor = { region: area.name, factor }
    } else p.factor = factor
  }
  private disturbance(e: Disturbance, parent?: string) {
    const s = this.s,
      p = s.physical,
      k = e.target,
      u = p.units[k],
      d = p.dc[k],
      edge = this.grid.edge(k)
    let text = ''
    switch (e.type) {
      case 'trip':
        if (p.unavailable[k]) return
        p.unavailable[k] = true
        if (u || d) {
          const a = u ?? d
          a.online = false
          a.p = 0
          a.target = 0
        }
        if (edge?.kind === 'line') {
          p.opened[k + ':F'] = true
          p.opened[k + ':T'] = true
        }
        text = '保护动作 · ' + this.grid.name(k) + (edge?.kind === 'line' ? ' 两端跳闸' : ' 退出')
        break
      case 'repair':
        delete p.unavailable[k]
        if (u) {
          const gen = this.grid.model.generators.find((x) => x.id === k)!
          u.cap = gen.max
          if (!u.online) {
            u.online = true
            u.p = gen.min
            u.target = gen.min
          }
        }
        if (d) d.online = true
        text = this.grid.name(k) + (edge?.kind === 'line' ? ' · 闭锁解除，等待送电' : ' · 设备恢复可用')
        break
      case 'open':
        p.opened[k] = true
        text = this.grid.name(k) + ' · 分闸'
        break
      case 'load':
        s.loadScale = e.value!
        this.trackLoad(s.t)
        text = '负荷工况变化'
        break
      case 'derate': {
        const gen = this.grid.model.generators.find((x) => x.id === k)!
        u.cap = Math.max(gen.min, gen.max * e.value!)
        u.p = Math.min(u.cap, u.p)
        u.target = Math.min(u.cap, u.target)
        text = gen.name + ' · 可用出力下降'
        break
      }
      case 'lock':
      case 'unlock':
        p.locked[k] = e.type === 'lock'
        text = this.grid.name(k) + (p.locked[k] ? ' · 远控闭锁' : ' · 远控释放')
        break
      case 'telemetry':
      case 'restoreTelemetry':
        p.missing[k] = e.type === 'telemetry'
        text = this.grid.name(k) + (p.missing[k] ? ' · 量测中断' : ' · 量测恢复')
        break
    }
    this.recalc('disturbance', text, k, undefined, parent)
  }
  inject(d: Disturbance) {
    if (this.end || d.at <= this.s.t) throw Error('只能注入尚未发生的事件')
    validateEvent(this.grid, d, this.scenario.config.duration)
    this.s.injected.push(clone(d))
    this.s.injected.sort((a, b) => a.at - b.at)
    this.mark('system', '')
    this.current.scheduled = [clone(d)]
  }
  private boundary(until: number) {
    const s = this.s,
      { config, events } = this.scenario
    let at = Math.min(
      until,
      config.duration,
      s.t + config.step,
      s.controlAt + config.controlPeriod,
      events[s.cursor]?.at ?? Infinity,
      s.injected[0]?.at ?? Infinity
    )
    for (const cmd of s.pending) at = Math.min(at, cmd.due!)
    for (const t of Object.values(s.timers)) at = Math.min(at, t + config.limits.allowedSeconds)
    if (at <= s.t) throw Error('无效时钟边界')
    const elapsed = at - s.t,
      p = s.physical
    // Only targets already in force during the previous interval may ramp.
    const past = Object.fromEntries(
      [...this.grid.model.generators, ...this.grid.model.dc].map((u) => {
        const d = p.units[u.id] ?? p.dc[u.id]
        return [u.id, { p: d.p, target: d.target, online: d.online }]
      })
    )
    s.t = at
    s.interval = { elapsed, past }
    this.completeBoundary()
  }
  private completeBoundary() {
    const s = this.s,
      p = s.physical,
      at = s.t,
      { config, events } = this.scenario
    const { past, elapsed } = s.interval!
    while (events[s.cursor]?.at === at) this.disturbance(events[s.cursor++])
    while (s.injected[0]?.at === at) this.disturbance(s.injected.shift()!)
    for (const [key, t] of Object.entries(s.timers))
      if (s.timers[key] !== undefined && at - t >= config.limits.allowedSeconds)
        this.disturbance({ at, type: 'trip', target: key }, s.lastEvent)
    while (s.pending.some((a) => a.due === at)) {
      const [a] = s.pending.splice(
        s.pending.findIndex((a) => a.due === at),
        1
      )
      this.execute(a)
    }
    for (const u of [...this.grid.model.generators, ...this.grid.model.dc]) {
      const d = p.units[u.id] ?? p.dc[u.id],
        old = past[u.id]
      if (d.online && old.online && near(d.p, old.p) && !interlocked(this.grid, p, u.id)) {
        if ('bus' in u && this.result.supply[this.grid.busIndex.get(u.bus)!] !== SUPPLIED) continue
        d.p = Math.min(d.cap, ramp(d.p, old.target, u.ramp * elapsed))
      }
    }
    s.weather = {
      temp: interpolate(this.scenario.weather, at, 1),
      wind: interpolate(this.scenario.weather, at, 2),
    }
    this.trackLoad(at)
    let notice = ''
    if (at >= s.controlAt + config.controlPeriod) {
      s.controlAt = at
      const old = s.agc.shortfall
      allocate(this.grid, s, this.result)
      if (!near(old, s.agc.shortfall)) notice = s.agc.shortfall ? '简化 AGC 调节饱和' : '调节余量恢复'
    }
    delete s.interval
    this.recalc('control', notice, 'AGC', undefined, s.lastEvent)
    if (at >= config.duration) this.finish(true)
  }
  advance(seconds: number, stop?: () => boolean) {
    if (this.end) throw Error('演练已结束')
    if (!Number.isInteger(seconds) || seconds <= 0) throw Error('步长须为正整数秒')
    const end = this.s.t + seconds
    while (!this.end && this.s.t < end) {
      this.boundary(end)
      if (this.s.phase === 'exception' || stop?.()) break
    }
  }
  step(action?: Command, advanceSeconds?: number) {
    const receipt = action ? this.command(action) : undefined
    if (advanceSeconds) this.advance(advanceSeconds)
    const observation = this.observe()
    return {
      observation,
      reward: 0,
      terminated: this.s.phase === 'finished',
      truncated: ['truncated', 'exception'].includes(this.s.phase),
      info: { receipt },
    }
  }
  setClock(running: boolean, speed = this.s.speed, instructor = false) {
    if (this.end) throw Error('演练已结束')
    if (!running && !this.canPause && !instructor) throw Error('考试不允许暂停')
    if (speed !== this.s.speed && this.exam && !this.scenario.config.exam.allowRate && !instructor)
      throw Error('考试不允许调整倍速')
    if (!this.scenario.config.speeds.includes(speed)) throw Error('不支持的倍速')
    if (running && !this.current.m.summary.valid) throw Error('求解异常，请单步复核')
    this.s.speed = speed
    this.s.phase = running ? 'running' : 'paused'
    this.mark('clock', (running ? '运行' : '暂停') + ' · ' + speed + '×')
  }
  finish(timeout = false) {
    if (this.end) return
    for (const pending of this.s.pending.splice(0)) {
      const a = { ...pending, status: 'failed' as const, message: '演练结束，命令未执行' }
      this.mark('command', a.message, a.command.intent.target, false, a, pending.eventId)
    }
    this.s.phase = timeout ? 'truncated' : 'finished'
    this.mark('finish', timeout ? '演练到时' : '演练结束')
  }
  getFrame(v: number) {
    const frame = this.frames[v]
    if (!frame || frame.s.v !== v) throw Error('快照不存在')
    return frame
  }
  visibleFrame(v = this.s.v) {
    const frame = this.getFrame(v),
      t = frame.s.t - this.scenario.latency
    while (v > 0 && this.frames[v].s.t > t) v--
    return this.frames[v]
  }
  history(v = this.s.v) {
    const f = this.visibleFrame(v)
    return this.frames.slice(0, f.s.v + 1).flatMap((f) => f.log)
  }
  observe(v = this.s.v) {
    const now = this.getFrame(v).s,
      f = this.visibleFrame(v),
      sc = this.scenario
    const { summary, network, units, dc, sections, zones } = f.m
    const receipts: Receipt[] = []
    for (let j = v; j >= 0 && receipts.length < 8; j--)
      for (const l of this.frames[j].log) if (l.receipt) receipts.push(l.receipt)
    const logs: LogItem[] = []
    for (let j = f.s.v; j >= 0 && logs.length < 32; j--) logs.unshift(...this.frames[j].log)
    return {
      id: this.id,
      parent: this.parent,
      profile: publicProfile(sc.profile),
      authority: sc.authority,
      localFactor: f.s.physical.localFactor,
      snapshot: sc.initial.name,
      stamp: sc.initial.timestamp,
      source: sc.model.source,
      version: now.v,
      t: now.t,
      measuredAt: f.s.t,
      meterVersion: f.s.v,
      duration: sc.config.duration,
      phase: now.phase,
      speed: now.speed,
      mode: sc.opts.mode,
      course: this.exam
        ? {
            area: sc.course.area,
            level: sc.course.level,
            duration: sc.course.duration,
            id: 'exam',
            title: '独立考核',
            brief: '按考核要求完成调度。',
            goal: '保障供电，遵守调度流程',
          }
        : sc.course,
      hint: this.exam ? undefined : sc.hint,
      canPause: this.canPause,
      canWatch: this.canWatch,
      canStudy:
        !this.exam &&
        !sc.latency &&
        !ended(now) &&
        now.phase !== 'exception' &&
        !Object.values(f.s.physical.missing).some(Boolean),
      canStep: !this.exam || sc.config.exam.allowStep,
      canRate: !this.exam || sc.config.exam.allowRate,
      areas: sc.model.areas,
      boundary: sc.model.boundary,
      speeds: sc.config.speeds,
      step: sc.config.step,
      limits: sc.config.limits,
      branchCount: this.grid.edges.length,
      switchCount: this.grid.switches,
      weather: f.s.weather,
      areaWeather: Object.fromEntries(
        Object.entries(sc.areaWeather ?? {}).map(
          ([name, points]) =>
            [name, { temp: interpolate(points, f.s.t, 1), wind: interpolate(points, f.s.t, 2) }] as const
        )
      ),
      alarms: f.s.alarms,
      agc: f.s.agc,
      pending: now.pending,
      logs,
      receipts,
      network,
      units,
      dc,
      sections,
      zones,
      summary,
    }
  }
  private computedSnapshot?: { v: number; result: PowerResult }
  computed(f: Frame) {
    if (f.s.v === this.s.v) return this.result
    if (f.s.v === this.computedSnapshot?.v) return this.computedSnapshot.result
    const result = this.solver.solve(f.s.physical)
    if (f.m.summary.valid && !result.valid) throw Error('历史量测复算失败，需复核')
    this.computedSnapshot = { v: f.s.v, result }
    return result
  }
  detail(group: Group, v = this.s.v) {
    const f = this.visibleFrame(v),
      out = page(this.grid, f.s.physical, this.computed(f), group)
    if (!f.m.summary.valid) {
      for (const bus of out.buses) bus.vm = bus.angle = null
      for (const edge of out.edges) edge.p = edge.q = edge.pt = edge.qt = edge.loading = null
    }
    return out
  }
  // Start from the measured present. Freeze external inputs, including load
  // forecasts. Pending actions, ramping, AGC and intrinsic protection still run.
  studyCopy() {
    if (this.exam || this.end || this.s.phase === 'exception' || this.scenario.latency)
      throw Error('当前模式禁止预演')
    if (Object.values(this.s.physical.missing).some(Boolean)) throw Error('量测不完整，暂停推演')
    const { t, weather } = this.s
    const priv = {
      ...this.scenario,
      events: [],
      weather: [[t, weather.temp, weather.wind]],
      curve: [[t, interpolate(this.scenario.curve, t)]],
    }
    const temp = new Episode(priv, this.id, [this.current])
    temp.s.injected = []
    temp.s.cursor = 0
    temp.s.phase = 'paused'
    return temp
  }
  preview(intent: Intent) {
    const temp = this.studyCopy()
    const cmd = temp.command({
      id: crypto.randomUUID(),
      version: temp.s.v,
      intent,
      ticket: '',
      reason: '预演',
    })
    if (cmd.status === 'rejected') throw Error(cmd.message)
    const wait = cmd.due! - temp.s.t + (intent.kind === 'switch' ? 0 : 15)
    if (wait) temp.advance(wait)
    return { summary: temp.current.m.summary, t: temp.s.t }
  }
  archive(): Archive {
    return { id: this.id, scenario: this.scenario, frames: this.frames, parent: this.parent }
  }
  snapshot() {
    return { id: this.id, version: this.s.v }
  }
  // When restoring a point before a teacher scheduled an event, carry the
  // same exogenous input to the child. Already queued events live in f.s.
  private laterSchedules(version: number) {
    const inherited: Disturbance[] = []
    for (let i = version + 1; i < this.frames.length; i++) {
      const f = this.frames[i]
      if (f.scheduled) inherited.push(...f.scheduled)
      else if (f.s.injected.length > this.frames[i - 1].s.injected.length) {
        // Legacy archives recorded only the sorted queue. Preserve multiplicity.
        const previous = this.frames[i - 1].s.injected.map((e) => JSON.stringify(e))
        for (const e of f.s.injected) {
          const j = previous.indexOf(JSON.stringify(e))
          if (j === -1) inherited.push(e)
          else previous.splice(j, 1)
        }
      }
    }
    return inherited.filter((e) => e.at > this.frames[version].s.t)
  }
  restore(version: number, id: string = crypto.randomUUID(), recorded?: Disturbance[]) {
    if (this.exam && !this.end) throw Error('考试进行中，禁止分支')
    const f = this.getFrame(version)
    if (ended(f.s)) throw Error('请选择结束前的时刻')
    const sc = clone(this.scenario)
    sc.opts.mode = 'practice'
    const temp = new Episode(sc, id, this.frames.slice(0, version + 1), { id: this.id, version })
    temp.s.phase = 'paused'
    if (temp.s.interval) temp.completeBoundary()
    const inherited = recorded ?? this.laterSchedules(version)
    if (inherited.length) {
      temp.s.injected.push(...clone(inherited))
      temp.s.injected.sort((a, b) => a.at - b.at)
    }
    temp.recalc('branch', '从版本 ' + version + ' 开始分支练习', 'SYSTEM')
    if (inherited.length) temp.current.scheduled = clone(inherited)
    return temp
  }
  static reset(opts: Create) {
    return new Episode(generate(opts))
  }
}
export type Observation = ReturnType<Episode['observe']>
