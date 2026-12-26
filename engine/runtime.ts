import { assetName, searchKey } from './assetNames'
import { topology, atlasState } from './atlas'
import { publicProfile } from './model'
import { z } from 'zod'
import { portfolio, initialStates, type Profile } from './model'
import { Episode, type Observation, type Archive } from './episode'
import { mission, type Mission } from './mission'
import { evaluate, findings, type Review } from './evaluation'
import {
  generate,
  courses,
  CreateSchema,
  DirectorSchema,
  EventSchema,
  teaching,
  type Scenario,
} from './scenario'
import { CommandSchema } from './commands'
import { study, StudySchema } from './planning'
import { watch } from './watch'
import { Investigation, HuntStart, HuntView, HuntAnswer } from './hunt'

export type Actor = { id: string; role: 'learner' | 'instructor' | 'admin' | 'local' }
export type Listing = {
  id: string
  owner: string
  mode: string
  course: string
  model: string
  time: number
  phase: string
  updated: string
  version: number
  parent?: string
  stars?: number
  lessonId?: string
  tier?: import('./difficulty').Tier
}
export type RecordData = { archive: Archive; owner: string; reviews: Review[] }
export interface Store {
  persistent: boolean
  list(owner?: string): Promise<Listing[]>
  read(id: string): Promise<RecordData | undefined>
  write(list: Listing, record: RecordData, from: number): Promise<void>
}
export type Request = { op: string; id?: string; data?: unknown }
export type ResponseMessage = {
  seq: number
  result?: unknown
  error?: string
  status?: number
  obs?: Observation
}
export class RequestError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message)
  }
}
export function deny(msg = '无权访问该演练或操作'): never {
  throw new RequestError(msg, 403)
}
export type Catalog = {
  actor: Actor
  models: ReturnType<typeof publicProfile>[]
  snapshots: { id: string; name: string; timestamp: string }[]
  courses: typeof courses
  rules: typeof teaching
  persistent: boolean
}
export type Room = { owner: string; ep: Episode; reviews: Review[]; saved: number }
const speed = z.object({ speed: z.number().optional() })
const position = z.object({ v: z.coerce.number().int().nonnegative().optional() })
const reviewSchema = z
  .object({
    v: z.number().int(),
    ruleId: z.string(),
    decision: z.enum(['符合', '不符合', '无法判定', '不适用']),
    reason: z.string().trim().min(1).max(200),
  })
  .strict()
export function listing(room: Room): Listing {
  const { ep } = room,
    s = ep.s
  return {
    id: ep.id,
    owner: room.owner,
    mode: ep.scenario.opts.mode,
    course: ep.exam ? '独立考核' : ep.scenario.course.title,
    model: ep.grid.profile.name,
    time: s.t,
    phase: s.phase,
    updated: new Date().toISOString(),
    version: s.v,
    parent: ep.parent?.id,
    tier: ep.exam ? undefined : (ep.scenario.training?.tier ?? 'standard'),
    lessonId: ep.exam || ep.scenario.opts.program ? undefined : ep.scenario.course.id,
    stars:
      ep.end && !ep.exam
        ? mission(
            ep,
            ep.s.v,
            findings(ep).some((f) => f.verdict === '不符合')
          )?.stars
        : undefined,
  }
}
export function trend(e: Episode, v = e.s.v) {
  return e.frames.slice(Math.max(0, v - 90), v + 1).map((f) => ({
    t: f.s.t,
    loss: f.m.summary.valid && !f.m.summary.unverified ? f.m.summary.unserved : null,
    load: f.m.summary.demand,
    generation: f.m.summary.generation,
    reserve: f.m.summary.reserve,
    peak: f.m.summary.peak,
    exchange: f.m.summary.external,
    units: f.m.units.map((u) => [u.p, u.target]),
    dc: f.m.dc.map((d) => [d.p, d.target]),
    sections: f.m.sections.map((s) => s.flow),
    voltage: f.m.network.buses.map((b) => b.vm),
    flows: f.m.network.edges.map((b) => [b.p, b.loading]),
  }))
}
export type Trends = ReturnType<typeof trend>
export type Live = Observation & { trends: Trends; mission?: Mission }
function observe(e: Episode, v = e.s.v): Live {
  const obs = e.observe(v)
  const final = !e.exam && e.end && obs.meterVersion === e.s.v
  return {
    ...obs,
    trends: trend(e, obs.meterVersion),
    mission: mission(e, obs.meterVersion, final && findings(e).some((f) => f.verdict === '不符合')),
  }
}
export class Runtime {
  private rooms = new Map<string, Room>()
  private investigations = new Map<string, Investigation>()
  private plans = new Map<string, { sc: Scenario; owner: string; issuer: string }>()
  private timers = new Map<string, ReturnType<typeof setTimeout>>()
  private queue: Promise<unknown> = Promise.resolve()
  constructor(
    private store: Store,
    private publish: (obs: Live) => void,
    private onError: (msg: string) => void = () => {}
  ) {}
  private serial<T>(fn: () => Promise<T>) {
    const result = this.queue.then(fn)
    this.queue = result.catch(() => {})
    return result
  }
  request(a: Actor, r: Request) {
    return this.serial(() => this.handle(a, r))
  }
  close() {
    for (const t of this.timers.values()) clearTimeout(t)
    this.timers.clear()
  }
  private async load(id: string, actor: Actor) {
    let room = this.rooms.get(id)
    if (!room) {
      const record = await this.store.read(id)
      if (!record) deny()
      const { owner, archive: h, reviews } = record
      if (owner !== actor.id && actor.role !== 'instructor' && actor.role !== 'admin') deny()
      const ep = new Episode(h.scenario, h.id, h.frames, h.parent)
      room = { ep, owner, reviews, saved: ep.frames.length }
      if (ep.s.phase === 'running') {
        ep.setClock(false, ep.s.speed, true)
        await this.save(room)
      }
    }
    if (room.owner !== actor.id && actor.role !== 'instructor' && actor.role !== 'admin') deny()
    this.cache(room)
    return room
  }
  private cache(room: Room) {
    this.rooms.delete(room.ep.id)
    this.rooms.set(room.ep.id, room)
    for (const [id, r] of this.rooms) {
      if (this.rooms.size <= 3) break
      if (r !== room && r.ep.s.phase !== 'running') this.rooms.delete(id)
    }
  }
  private async save(room: Room) {
    const { ep, owner, reviews, saved } = room
    try {
      await this.store.write(listing(room), { archive: ep.archive(), owner, reviews }, saved)
      room.saved = ep.frames.length
    } catch {
      clearTimeout(this.timers.get(ep.id))
      this.timers.delete(ep.id)
      this.rooms.delete(ep.id)
      throw new RequestError('存储失败，已停止推进。请检查可用空间并重新载入最后一次成功快照。', 503)
    }
  }
  private run(room: Room, elapsed = 0) {
    const e = room.ep
    clearTimeout(this.timers.get(e.id))
    this.timers.delete(e.id)
    if (e.s.phase !== 'running') return
    const dt = Math.min(e.scenario.config.step, e.s.speed, ...e.s.pending.map((a) => a.due! - e.s.t))
    const tick = setTimeout(
      () => {
        this.serial(async () => {
          if (this.timers.get(e.id) !== tick || e.s.phase !== 'running') return
          const start = performance.now()
          e.advance(dt)
          await this.save(room)
          this.publish(observe(e))
          this.run(room, performance.now() - start)
        }).catch(() => {
          this.rooms.delete(e.id)
          this.timers.delete(e.id)
          this.onError('时钟已停止，请重新载入演练')
        })
      },
      Math.max(10, (dt * 1000) / e.s.speed - elapsed)
    )
    this.timers.set(e.id, tick)
  }
  private async start(ep: Episode, owner: string) {
    const room = { ep, owner, reviews: [], saved: 0 }
    await this.save(room)
    this.cache(room)
    return observe(ep)
  }
  private async handle(actor: Actor, { op, id, data = {} }: Request): Promise<unknown> {
    const teacher = actor.role === 'admin' || actor.role === 'instructor'
    if (op === 'models')
      return {
        actor,
        models: portfolio.map(publicProfile),
        courses,
        snapshots: initialStates.map(({ id, name, timestamp }) => ({ id, name, timestamp })),
        rules: teaching,
        persistent: this.store.persistent,
      } satisfies Catalog
    if (op === 'list') return this.store.list(teacher ? undefined : actor.id)
    if (op === 'generate' || op === 'new') {
      const input = z
        .object({
          scenario: z.string().optional(),
          options: CreateSchema.optional(),
          director: DirectorSchema.optional(),
        })
        .strict()
        .parse(data)
      if (input.director && !teacher) deny()
      if (input.options?.mode === 'exam' && !teacher) deny('考试须由教员分配')
      let owner = actor.id,
        sc: Scenario
      if (input.scenario) {
        const plan = this.plans.get(input.scenario)
        if (!plan || plan.issuer !== actor.id) deny()
        sc = plan.sc
        owner = plan.owner
      } else {
        const opts = input.options ?? CreateSchema.parse({})
        if (opts.mode === 'exam') opts.seed = crypto.getRandomValues(new Uint32Array(1))[0]
        sc = generate(opts, input.director)
        owner = input.director?.examinee ?? actor.id
      }
      if (op === 'generate') {
        if (this.plans.size >= 64) this.plans.delete(this.plans.keys().next().value!)
        const key = crypto.randomUUID()
        this.plans.set(key, { sc, owner, issuer: actor.id })
        return {
          scenario: key,
          course: sc.course,
          model: publicProfile(sc.profile),
          feasibility: sc.feasibility,
        }
      }
      const ep = new Episode(sc)
      // A challenge opens on the first disturbance. The whole prelude stays
      // in the archive. Never skip ahead in an exam or a custom script.
      if (!ep.exam && (sc.source === '合成应急挑战' || sc.training?.tier === 'guided') && sc.events.length)
        ep.advance(sc.events[0].at)
      return this.start(ep, owner)
    }
    if (!id) throw new RequestError('缺少会话标识')
    const room = await this.load(id, actor),
      e = room.ep
    switch (op) {
      case 'observation':
        return observe(e)
      case 'events':
        return e.history()
      case 'replay': {
        if (!e.end && !teacher) deny('演练结束后开放回放')
        return observe(e, position.parse(data).v)
      }
      case 'evaluation':
        if (!e.end) deny('尚未结束演练')
        return evaluate(e, room.reviews)
      case 'topology':
        return topology(e.grid)
      case 'field': {
        const { v } = position.required().parse(data)
        if (!e.end && v !== e.s.v) throw new RequestError('全网量测版本已变化', 409)
        return atlasState(e, v)
      }
      case 'detail': {
        const d = position.extend({ group: z.string() }).parse(data)
        if (d.v !== undefined && !e.end && d.v !== e.s.v) throw new RequestError('已过期，请刷新拓扑', 409)
        const group = e.grid.groups.get(d.group)
        if (!group) throw new RequestError('分区不存在')
        return { ...e.detail(group, d.v), version: d.v ?? e.s.v }
      }
      case 'search': {
        const { q, zone } = z
          .object({ q: z.string().max(60).default(''), zone: z.string().optional() })
          .parse(data)
        const term = searchKey(q)
        const alias = /[a-z]/.test(term)
        const hits: { id: string; name: string; group: string; zone: string }[] = []
        const matches = (s: string) => searchKey(s).includes(term)
        for (const group of e.grid.groups.values()) {
          if (zone && group.zone !== zone) continue
          if (zone && !q)
            hits.push({
              id: group.id,
              name: e.grid.name(group.zone) + ' · ' + group.buses.length + ' 母线',
              group: group.id,
              zone,
            })
          else
            for (const list of [
              group.buses.map((i) => e.grid.buses[i]),
              group.edges.map((i) => e.grid.edges[i]),
            ]) {
              for (const a of list)
                if (matches(a.id + ' ' + a.name) || (alias && matches(assetName(a.name))))
                  hits.push({ id: a.id, name: a.name, group: group.id, zone: group.zone })
            }
          if (!zone && hits.length >= 60) break
        }
        return zone ? hits : hits.slice(0, 60)
      }
      case 'source-round':
      case 'source-view':
      case 'source-answer': {
        if (room.owner !== actor.id || e.exam || e.scenario.latency) deny('仅限本人的即时量测练习')
        if (op === 'source-round') {
          const task = new Investigation(e, HuntStart.parse(data))
          const opening = task.open(e)
          // Hold one in-memory exercise per episode. No campaign, exam or
          // replay frame stores its solution or changes when a probe is made.
          this.investigations.delete(e.id)
          if (this.investigations.size >= 6)
            this.investigations.delete(this.investigations.keys().next().value!)
          this.investigations.set(e.id, task)
          return opening
        }
        const task = this.investigations.get(e.id)
        const input = op === 'source-view' ? HuntView.parse(data) : HuntAnswer.parse(data)
        if (!task || task.key !== input.key) throw new RequestError('本局辨源已失效，请重新开始', 409)
        return 'view' in input ? task.read(e, input.view) : task.answer(e, input.bus)
      }
      case 'study': {
        if (e.scenario.latency || e.exam) deny('该课程关闭推演')
        return study(e, StudySchema.parse(data))
      }
      case 'preview': {
        const intent = CommandSchema.shape.intent.parse(data)
        if (e.scenario.latency || e.exam) deny('该课程关闭预演')
        return e.preview(intent)
      }
      case 'branch': {
        const version = position.required().parse(data).v
        if (e.exam && !e.end) deny()
        return this.start(e.restore(version), actor.id)
      }
      case 'truth':
        if (!teacher) deny()
        return { scenario: e.scenario, s: e.s, m: e.current.m }
      case 'review': {
        if (!teacher || !e.end) deny()
        const item = reviewSchema.parse(data)
        const source = evaluate(e).conditions.find((f) => f.v === item.v && f.rule.id === item.ruleId)
        if (!source) throw new RequestError('原判定不存在')
        room.reviews.push({
          ...item,
          original: source.verdict,
          reviewer: actor.id,
          at: new Date().toISOString(),
        })
        await this.save(room)
        return room.reviews
      }
      case 'inject':
        if (!teacher) deny()
        e.inject(EventSchema.parse(data))
        break
      case 'actions': {
        if (room.owner !== actor.id) deny('不可代替学员下令')
        const receipt = e.command(CommandSchema.parse(data), actor.id)
        if (room.saved !== e.frames.length) {
          await this.save(room)
          this.run(room)
          this.publish(observe(e))
        }
        return { receipt, observation: observe(e) }
      }
      case 'watch': {
        if (room.owner !== actor.id || !e.canWatch) deny('该场景不支持值守')
        if (z.object({ version: z.number().int().nonnegative() }).strict().parse(data).version !== e.s.v)
          throw new RequestError('工况已变，请重新核对', 409)
        watch(e)
        break
      }
      case 'advance': {
        if (!teacher && e.exam && !e.scenario.config.exam.allowStep) deny('考试不允许手动推进')
        if (e.s.phase === 'running') throw new RequestError('请先暂停连续运行')
        e.advance(z.object({ seconds: z.number().int().positive().max(120) }).parse(data).seconds)
        break
      }
      case 'resume':
      case 'pause':
        e.setClock(op === 'resume', speed.parse(data).speed, teacher)
        break
      case 'finish':
        e.finish()
        break
      default:
        throw new RequestError('未知操作', 404)
    }
    await this.save(room)
    this.run(room)
    const obs = observe(e)
    this.publish(obs)
    return obs
  }
}
export function failure(err: unknown) {
  if (err instanceof z.ZodError) return { error: '字段格式或范围不正确', status: 422 }
  if (err instanceof RequestError) return { error: err.message, status: err.status }
  return {
    error:
      err instanceof Error && /^[\u4E00-\u9FFF]/.test(err.message)
        ? err.message
        : '运行失败，请核对输入或联系教员',
    status: 400,
  }
}
