import { z } from 'zod'
import { modelFor, portfolio } from './model'
import legacy from '../data/courses.json'
import drills from '../data/province-training.json'
import specials from '../data/regional-missions.json'
import combined from '../data/combined-missions.json'
import incidents from '../data/incidents.json'

// Published metadata and private scenario details are kept separate. Goals
// are evaluated on the episode's frozen copy, even if a lesson is revised.
const requirement = z.discriminatedUnion('test', [
  z.object({ test: z.literal('online'), id: z.string() }),
  z.object({ test: z.literal('supply'), id: z.string() }),
  z.object({ test: z.literal('increase'), id: z.string(), mw: z.number().positive() }),
  z.object({ test: z.literal('decrease'), id: z.string(), mw: z.number().positive() }),
  z.object({ test: z.literal('relieve'), id: z.string(), percent: z.number().positive().max(100) }),
  z.object({ test: z.literal('replace'), id: z.string(), mw: z.number().positive() }),
])
export type Requirement = z.infer<typeof requirement>
const incidentLimits = z.object({
  metric: z.enum(['peak', 'gap', 'east']),
  limit: z.number().positive(),
  riskSeconds: z.number().int().positive(),
  orders: z.number().int().positive(),
})
export type IncidentLimits = z.infer<typeof incidentLimits>
export type Rubric =
  | ({ kind: 'incident' } & IncidentLimits)
  | { kind: 'transfer'; tie: string; line: string }
  | { kind: 'restore'; line: string }
  | { kind: 'support'; unit: string; gain: number }
  | { kind: 'pair'; units: string[]; gain: number }
  | { kind: 'regional'; label: string; requirements: Requirement[]; followUp?: boolean }
type Sheet = {
  id: string
  title: string
  model: string
  kind: string
  area: string
  level: number
  goal: string
  brief: string
  hint: string
  duration: number
  gain?: number
  topic?: string
  tag?: string
  alternatives?: Sheet['events'][]
  rubric?: Rubric
  events: { at: number; type: string; target: string; value?: number }[]
}
function common({ model, maintenance, restore, support, agc }: (typeof drills)[number]): Sheet[] {
  const profile = portfolio.find((p) => p.id === model)!
  const grid = modelFor(profile)
  const title = (id: string) => {
    const asset = [...grid.lines, ...grid.generators].find((e) => e.id === id)
    if (!asset) throw Error('未知共训设备 ' + model + ' / ' + id)
    return asset.name
  }
  const meta = { model, area: '区域调度席', kind: '共训' }
  const primary = title(maintenance.line),
    tie = title(maintenance.tie),
    fault = title(restore.line)
  const limited = title(support.unit)
  const names = agc.units.map(title).join('、')
  return [
    {
      ...meta,
      id: 'support-' + model,
      title: '备用接力',
      topic: '备用接力',
      level: 2,
      duration: 240,
      goal: limited + '受限，由其余电源接替出力',
      brief:
        profile.short + '的调节备用将被调用。核对受限机组的实际出力与可用上限，将缺额分配给其他在线机组。',
      hint: '点机组查看余量和爬坡速度。增发量按其余机组相对开局的合计变化计算。',
      rubric: { kind: 'support', unit: support.unit, gain: support.gain },
      events: [{ at: 35, type: 'derate', target: support.unit, value: support.fraction }],
    },
    {
      ...meta,
      id: 'restore-' + model,
      title: '双端复电',
      topic: '双端复电',
      level: 2,
      duration: 240,
      goal: '核实' + fault + '的闭锁状态，按票恢复两端',
      brief:
        '线路退出后先确认告警。检修释放前保持断开，释放后记录票号和理由，依教学操作票依次合上首端和末端。',
      hint: '检修释放只解除闭锁。每一步操作后检查位置回报，确保首端已合再合末端。',
      rubric: { kind: 'restore', line: restore.line },
      events: [
        { at: 30, type: 'trip', target: restore.line },
        { at: restore.release, type: 'repair', target: restore.line },
      ],
    },
    {
      ...meta,
      id: 'transfer-' + model,
      title: '检修转供',
      topic: '检修转供',
      level: 3,
      duration: 270,
      goal: maintenance.site + '检修，先接通' + tie + '再退出' + primary,
      brief:
        '负荷回落后开始操作。核对备用路径，保持供电，完成双端断开并维持转供至交班。留意转移后的断面和电压。',
      hint: '先核对备用线实际合位，再依次断开检修线路两端。根据需要调整机组，缓解转供后的压力。',
      rubric: { kind: 'transfer', tie: maintenance.tie, line: maintenance.line },
      events: [{ at: 25, type: 'load', target: 'SYSTEM', value: 0.97 }],
    },
    {
      ...meta,
      id: 'agc-' + model,
      title: 'AGC 联调',
      topic: 'AGC 联调',
      level: 3,
      duration: 240,
      goal: '只投入' + names + '参与简化 AGC',
      brief:
        '负荷变化后重编参与组，设置两台机组的合计功率目标。观察出力爬坡和跟踪偏差，直至两机合计达到计划。',
      hint: '在调度指令中打开简化 AGC。取消其余机组，两台指定机组的参与系数均应大于零。',
      rubric: { kind: 'pair', units: agc.units, gain: agc.gain },
      events: [{ at: 30, type: 'load', target: 'SYSTEM', value: 1.035 }],
    },
  ]
}
const specialSchema = z
  .object({
    id: z.string(),
    model: z.string(),
    title: z.string(),
    label: z.string(),
    level: z.number().int().min(1).max(5),
    duration: z.number().int().positive(),
    goal: z.string(),
    brief: z.string(),
    hint: z.string(),
    events: z
      .array(
        z
          .object({ at: z.number(), type: z.string(), target: z.string(), value: z.number().optional() })
          .strict()
      )
      .nonempty(),
    requirements: z.array(requirement).min(1).max(4),
  })
  .strict()
const emergency = incidentLimits
  .extend({
    id: z.string(),
    model: z.string(),
    title: z.string(),
    level: z.number().int().min(1).max(5),
    tag: z.string(),
    goal: z.string(),
    brief: z.string(),
    duration: z.number().int().positive(),
    events: specialSchema.shape.events,
    alternatives: z.array(specialSchema.shape.events).min(1),
  })
  .strict()
const combinedSchema = specialSchema
  .extend({
    requirements: z.array(requirement).min(3).max(4),
  })
  .refine(({ events, duration }) => {
    const faults = events.filter((e) => e.type === 'trip' || e.type === 'derate')
    return (
      faults.length === 2 &&
      faults[0] === events[0] &&
      faults[1].at - faults[0].at >= 100 &&
      faults[1].at < duration - 60 &&
      faults[0].target !== faults[1].target &&
      events.every((e, i) => e.at <= duration && (!i || e.at > events[i - 1].at))
    )
  }, '综合处置应包含两次独立扰动并留出复稳时间')

export const lessons: Sheet[] = [
  ...legacy.map((lesson) => ({ ...lesson, topic: lesson.kind === '共训' ? '晚峰平衡' : undefined })),
  ...specialSchema
    .array()
    .parse(specials)
    .map(({ label, requirements, ...sheet }): Sheet => ({
      ...sheet,
      area: '区域调度席',
      kind: '专属',
      rubric: { kind: 'regional', label, requirements },
    })),
  ...drills.flatMap(common),
  ...combinedSchema
    .array()
    .parse(combined)
    .map(({ label, requirements, ...sheet }): Sheet => ({
      ...sheet,
      area: '区域调度席',
      kind: '进阶',
      tag: label,
      rubric: { kind: 'regional', label, requirements, followUp: true },
    })),
  ...emergency
    .array()
    .parse(incidents)
    .map(({ orders, metric, limit, riskSeconds, ...item }): Sheet => ({
      ...item,
      kind: '挑战',
      area: item.model === 'union' ? '总调度席' : '区域调度席',
      rubric: { kind: 'incident', orders, metric, limit, riskSeconds },
      hint: '从供电方向和潮流余量判断风险。比较不同处置顺序，留意方案生效前的风险时间和交班时的余度。',
    })),
]
if (new Set(lessons.map((l) => l.id)).size !== lessons.length) throw Error('演练编号重复')
