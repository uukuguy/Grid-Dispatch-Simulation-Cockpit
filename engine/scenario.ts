import { tiers, difficulty, secondaryFault } from './difficulty'
import { ProgramSchema, compileProgram } from './program'
import { stationWeather } from './weather'
import { z } from 'zod'
import { Grid, demoGrid, draw, portfolio } from './model'
import type { Authority } from './authority'
import settings from '../data/config.json'
import { lessons } from './workbook'
import samples from '../data/samples.json'
import rules from '../data/rules.json'

const pos = z.number().positive(),
  second = pos.int().max(86400)
export const ConfigSchema = z
  .object({
    version: z.string(),
    step: second.max(60),
    duration: second,
    speeds: z.array(pos.max(120)).min(1),
    speed: pos,
    breakerDelay: second,
    couplerDelay: second,
    agcDelay: second,
    controlPeriod: second,
    solver: z.object({
      tolerance: pos.max(0.0001),
      iterations: second.max(80),
      qPasses: second.max(30),
      timeoutMs: pos.max(60000),
    }),
    limits: z.object({
      vmin: pos,
      vmax: pos,
      emergencyMin: pos,
      emergencyMax: pos,
      thermal: pos,
      emergency: pos,
      allowedSeconds: second,
      reserve: pos,
      balanceTolerance: pos,
    }),
    scoring: z.object({
      thermalSeconds: pos,
      voltageSeconds: pos,
      exchangeSeconds: pos,
      outageSeconds: pos,
      reserveSeconds: pos,
      rulePoints: pos,
      responseSeconds: pos,
      version: z.string(),
    }),
    weather: z.object({
      wind: pos,
      temp: z.number(),
      hazardHourly: pos,
      windowSeconds: second,
      windMultiplier: pos,
      repairSeconds: second,
    }),
    exam: z.object({ allowPause: z.boolean(), allowRate: z.boolean(), allowStep: z.boolean() }),
  })
  .refine(
    (c) =>
      c.speeds.includes(c.speed) &&
      c.limits.emergencyMin < c.limits.vmin &&
      c.limits.vmin < c.limits.vmax &&
      c.limits.vmax < c.limits.emergencyMax &&
      c.limits.thermal <= c.limits.emergency
  )
export const EventSchema = z
  .object({
    at: second,
    type: z.enum([
      'trip',
      'open',
      'derate',
      'load',
      'repair',
      'lock',
      'unlock',
      'telemetry',
      'restoreTelemetry',
    ]),
    target: z.string().min(1).max(60),
    value: z.number().optional(),
    block: z.string().max(50).optional(),
  })
  .strict()
export type Disturbance = z.infer<typeof EventSchema>
export const CreateSchema = z
  .object({
    model: z.string().default('harbor'),
    snapshot: z.string().default('evening'),
    course: z.string().optional(),
    tier: z.enum(tiers).optional(),
    program: ProgramSchema.optional(),
    mode: z.enum(['practice', 'exam']).default('practice'),
    seed: z.number().int().min(0).max(4294967295).default(20261224),
  })
  .strict()
  .transform((o) => ({
    ...o,
    course:
      o.course ?? (o.model === 'lab' ? 'outage' : (lessons.find((l) => l.model === o.model)?.id ?? 'outage')),
  }))
export type Create = z.infer<typeof CreateSchema>
export const DirectorSchema = z
  .object({
    events: z.array(EventSchema).max(64).optional(),
    duration: second.min(30).max(3600).optional(),
    step: second.max(30).optional(),
    latency: z.number().int().min(0).max(30).optional(),
    level: z.number().int().min(1).max(5).optional(),
    examinee: z.string().min(4).max(80).optional(),
    objective: z.string().min(1).max(100).optional(),
    rules: z.array(z.string()).optional(),
    allowPause: z.boolean().optional(),
  })
  .strict()
export type Director = z.infer<typeof DirectorSchema>
export const courses = lessons.map(
  ({ id, title, area, level, goal, brief, duration, model, kind, topic, rubric, tag }) => ({
    id,
    model,
    kind,
    topic,
    tag,
    challenge:
      rubric?.kind === 'incident' ? { riskSeconds: rubric.riskSeconds, orders: rubric.orders } : undefined,
    models:
      kind === '挑战'
        ? [model]
        : model === 'union'
          ? ['union']
          : !rubric && (model === 'county' || model === 'harbor')
            ? [
                'county',
                'harbor',
                'lab',
                ...(kind === '专属' || kind === '共训' || kind === '进阶' ? ['union'] : []),
              ]
            : [model, 'union'],
    title,
    area,
    level,
    goal,
    brief,
    duration,
  })
)
export type Course = (typeof courses)[number]
export const teaching = rules.map((r) => ({
  ...r,
  version: '1.0',
  document: '潮境合成教学细则',
  documentVersion: '2026.1',
  status: '教学示例',
  effectiveFrom: '2026-01-01',
  effectiveTo: '2026-12-31',
  missing: '无法判定',
  review: true,
}))
export function validateEvent(g: Grid, d: Disturbance, duration: number) {
  const e = g.edge(d.target),
    gen = g.model.generators.some((u) => u.id === d.target),
    dc = g.model.dc.some((x) => x.id === d.target)
  const [key, side, ...more] = d.target.split(':')
  const breaker = g.edge(key)
  const lockable =
    gen ||
    dc ||
    !!(
      breaker &&
      !more.length &&
      (side === undefined || (breaker.kind === 'line' && (side === 'F' || side === 'T')))
    )
  const valid = {
    trip: e?.kind === 'line' || e?.kind === 'transformer' || dc || gen,
    repair: e?.kind === 'line' || e?.kind === 'transformer' || gen || dc,
    open: e?.kind === 'coupler',
    derate: gen && d.value !== undefined && d.value <= 1 && d.value > 0,
    load: d.target === 'SYSTEM' && d.value !== undefined && d.value >= 0.5 && d.value <= 1.5,
    lock: lockable,
    unlock: lockable,
    telemetry: !!g.bus(d.target),
    restoreTelemetry: !!g.bus(d.target),
  }
  if (!valid[d.type] || d.at > duration) throw Error('事件目标、时刻或参数与模型不匹配')
}
export function generate(opts: Create, director: Director = {}, grid = demoGrid(opts.model, opts.snapshot)) {
  const lesson = lessons.find((x) => x.id === opts.course)
  const entry = courses.find((c) => c.id === opts.course)
  if (
    !lesson ||
    !entry ||
    !entry.models.includes(opts.model) ||
    (lesson.model === 'union' && !grid.model.areas.length)
  )
    throw Error('课程与电网不匹配')
  const joint = !!grid.model.areas.length
  const local = portfolio.find((p) => p.id === lesson.model)!
  const area = grid.model.areas.find((a) => a.name === local.short)
  // The authored model owns dispatch rights. A localized seat caption must never grant access.
  const national = joint && lesson.model === 'union'
  const lead = national ? 'N' : (area?.id ?? grid.profile.id)
  const pre = area && area.id !== 'A0' ? area.id + '-' : ''
  const authority: Authority = {
    lead,
    joint,
    label: national
      ? '总调度席'
      : (area?.name ?? grid.profile.short) +
        (lesson.model === 'county' || opts.model === 'county' ? '片区调度席' : '区域调度席'),
    desks: national
      ? lesson.id === 'intertie' || lesson.id === 'alert-union'
        ? ['N', 'A0']
        : lesson.id === 'northbound'
          ? ['N', 'A3']
          : ['N']
      : [lead],
    prefix: pre,
    multiplier: area?.scale ?? 1,
  }
  const streams = {
    weather: { state: opts.seed },
    fault: { state: (opts.seed ^ 0x137711) >>> 0 },
    meter: { state: (opts.seed ^ 0x4858) >>> 0 },
    control: { state: (opts.seed ^ 0x53b9) >>> 0 },
  }
  const config = ConfigSchema.parse(settings)
  config.duration = director.duration ?? lesson.duration
  config.step = director.step ?? config.step
  config.exam.allowPause = director.allowPause ?? config.exam.allowPause
  const course = {
    ...courses.find((c) => c.id === opts.course)!,
    duration: config.duration,
    level: director.level ?? lesson.level,
    goal: director.objective ?? lesson.goal,
  }
  if (opts.tier && opts.tier !== 'standard' && (opts.mode === 'exam' || Object.keys(director).length))
    throw Error('自选难度仅适用于预设练习')
  const training = difficulty(course, opts.tier)
  if (training.speed) config.speed = training.speed
  const rubric = lesson.rubric ? structuredClone(lesson.rubric) : undefined
  if (rubric?.kind === 'incident') {
    rubric.orders = training.orders!
    rubric.riskSeconds = training.riskSeconds!
    course.challenge = { orders: rubric.orders, riskSeconds: rubric.riskSeconds }
  }
  if (director.rules?.some((id) => !teaching.some((r) => r.id === id))) throw Error('指定教学规则不存在')
  const selected = teaching.filter((r) => director.rules === undefined || director.rules.includes(r.id))
  const choice = lesson.alternatives ? Math.floor(draw(streams.fault) * lesson.alternatives.length) : -1
  const additional = opts.tier === 'guided' ? [] : (lesson.alternatives?.[choice] ?? [])
  let events = [...lesson.events, ...additional].map((e) => {
      const d = EventSchema.parse(e)
      if (area && d.target !== 'SYSTEM') d.target = pre + d.target
      return d
    }),
    source = '合成教学脚本',
    sample = '',
    probability = 0
  if (lesson.alternatives) {
    source = '合成应急挑战'
    sample = lesson.id + '-' + (opts.tier === 'guided' ? 'guided' : choice + 1)
    probability = opts.tier === 'guided' ? 1 : 1 / lesson.alternatives.length
  }
  const storm = lesson.id === 'storm'
  const weatherStation = area?.name ?? grid.model.areas[0]?.name ?? grid.profile.short
  const weather = stationWeather(weatherStation, opts.snapshot, lesson.id)
  const areaWeather: Record<string, number[][]> = Object.fromEntries(
    grid.model.areas.map(({ name }) => [
      name,
      name === weatherStation ? weather : stationWeather(name, opts.snapshot),
    ])
  )
  if (storm || lesson.id === 'history') {
    const options = samples.history.filter(
      (s) => s.weather === (storm ? '雷暴' : '高温') && s.period === '晚峰'
    )
    const block = options[Math.floor(draw(streams.fault) * options.length)]
    sample = block.sample
    source = storm ? '合成历史条件抽样 · 教学过采样' : '合成历史近似复演'
    const w = config.weather
    // Draw the time of one regional weather shock ONCE, not once per clock step.
    const dt = (-Math.log(1 - draw(streams.weather)) * 3600) / w.hazardHourly
    probability = storm ? 1 - Math.exp((-w.hazardHourly * w.windowSeconds) / 3600) : 1
    const start = block.start + (storm ? Math.floor(dt) : 0)
    if (storm) {
      for (const row of weather)
        if (row[0] >= 60 && row[0] <= 240) {
          row[1] -= 3
          row[2] *= w.windMultiplier
        }
    }
    if (!storm || dt <= w.windowSeconds) {
      const fast = (samples.stormPractice.fastRelease as Record<string, Record<string, number>>)[sample]
      for (const [i, target] of block.lines.entries()) {
        events.push(
          { at: start, type: 'trip', target, block: sample },
          {
            // The first bay line in the simultaneous bay/east outage
            // has an expedited inspection. Release never closes a breaker.
            at: start + (storm ? (fast?.[target] ?? w.repairSeconds + i * 55) : block.repair + i * 55),
            type: 'repair',
            target,
            block: sample,
          }
        )
      }
      if (storm)
        events.push(
          { at: start, type: 'telemetry', target: 'B3' },
          { at: start + 25, type: 'restoreTelemetry', target: 'B3' }
        )
    } else {
      // No lightning hit in the sampled window. Train on an announced
      // high-wind cap at the wind peak, without manufacturing a line trip.
      const { target, at, until, cap } = samples.stormPractice.windLimit
      events.push({ at, type: 'derate', target, value: cap }, { at: until, type: 'repair', target })
    }
  }
  if (training.tier === 'expert')
    events.push(
      ...secondaryFault(
        grid,
        authority,
        course,
        events,
        opts.seed,
        rubric?.kind === 'transfer' ? rubric.line : undefined
      )
    )
  if (opts.program) {
    if (opts.mode !== 'practice' || (opts.tier ?? 'standard') !== 'standard' || Object.keys(director).length)
      throw Error('自主编排只能用于新建标准练习')
    events = compileProgram(opts.program, events, config.duration, authority, opts.seed)
    source = '自主编排'
    sample = ''
    probability = 0
    course.title = '自编 · ' + course.title
    course.brief =
      (opts.program.append ? '保留原任务事件，叠加' : '采用') +
      opts.program.items.length +
      ' 项自编事件。沿用初始快照、气象和负荷曲线。按实际轨迹评价，本局不计星。'
    if (!opts.program.append) course.goal = '处置自编故障，保障供电、控制越限'
    course.challenge = undefined
  }
  if (director.events) {
    events = director.events
    source = '教员编排'
    sample = ''
    probability = 0
  }
  events = events.slice().sort((a, b) => a.at - b.at)
  const failed = new Set<string>()
  for (const e of events) {
    validateEvent(grid, e, config.duration)
    if (e.type === 'trip') {
      if (failed.has(e.target)) throw Error('事件重复退出')
      failed.add(e.target)
    }
    if (e.type === 'repair') failed.delete(e.target)
  }
  const latency = director.latency ?? 0
  const gain = lesson.gain ?? 0
  const curve =
    lesson.id === 'load'
      ? samples.peak
      : gain
        ? [
            [0, 1],
            [40, 1 + gain * 0.35],
            [95, 1 + gain * 0.88],
            [145 + lesson.level * 5, 1 + gain * 1.22],
            [220, 1 + gain * 0.83],
            [300, 1 + gain * 0.64],
          ]
        : samples.curve
  return {
    opts,
    authority,
    gain,
    rubric,
    training,
    profile: grid.profile,
    model: grid.model,
    initial: grid.initial,
    config,
    course,
    hint: opts.program ? '留意设备退出和恢复回报。线路闭锁解除后仍须核实两端开关位置。' : lesson.hint,
    events,
    generatorVersion: 'tg-2.3',
    solverVersion: 'NR-1.0',
    rules: selected,
    streams,
    latency,
    source,
    sample,
    probability,
    weather,
    areaWeather,
    curve,
    feasibility: '恢复可行性未验证',
    priority: ['disturbance', 'device', 'controller'],
  }
}
export type Scenario = ReturnType<typeof generate>
export function interpolate(points: number[][], t: number, k = 1) {
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]]
    if (t <= b[0]) return a[k] + (b[k] - a[k]) * Math.max(0, (t - a[0]) / (b[0] - a[0]))
  }
  return points[points.length - 1][k]
}
