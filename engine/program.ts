import { z } from 'zod'
import { draw } from './model'
import { canDispatch, type Authority } from './authority'
import type { Disturbance } from './scenario'

export const kinds = ['trip', 'derate', 'telemetry', 'lock', 'load', 'open'] as const
export type ProgramKind = (typeof kinds)[number]
const time = z.number().int().min(1).max(3600)
const item = z
  .object({
    type: z.enum(kinds),
    target: z.string().min(1).max(60),
    at: time,
    until: time.optional(),
    value: z.number().finite().optional(),
  })
  .strict()
export const ProgramSchema = z
  .object({
    append: z.boolean(),
    spread: z.number().int().min(0).max(30),
    items: z.array(item).min(1).max(8),
  })
  .strict()
export type Program = z.infer<typeof ProgramSchema>
export type Entry = Program['items'][number]
const recovery = {
  trip: 'repair',
  derate: 'repair',
  lock: 'unlock',
  load: 'load',
  telemetry: 'restoreTelemetry',
} as const

// Start a fresh practice from the same model, desk, snapshot and weather.
// Draw once per item, never per tick. The same offset moves both ends of
// the interval, so varying a seed cannot silently change a repair duration.
export function compileProgram(
  input: Program,
  script: Disturbance[],
  duration: number,
  desk: Authority,
  seed: number
) {
  const plan = ProgramSchema.parse(input)
  const state = { state: (seed ^ 0x2d886) >>> 0 }
  const events = plan.append ? script.slice() : []
  const asset = (id: string) => id.split(':')[0]
  const existing = new Set(events.map((e) => asset(e.target)))
  const used = new Map<string, number[][]>()
  for (const [i, entry] of plan.items.entries()) {
    const { at, until, type, target, value } = entry
    if (!canDispatch(desk, target) && !(type === 'load' && target === 'SYSTEM'))
      throw Error('只可编排当前调度范围内的设备')
    if (type === 'open' && until !== undefined) throw Error('母联分闸后需手动恢复')
    if ((type === 'load' || type === 'derate') !== (value !== undefined)) throw Error('请核对编排事件的幅值')
    if (at > duration || (until !== undefined && (until <= at || until > duration)))
      throw Error('释放必须晚于触发，所有事件须在本班内')
    const id = asset(target)
    if (existing.has(id)) throw Error('与原任务的设备事件重复，请另选设备或仅用自编事件')
    const min = Math.max(1 - at, -plan.spread),
      max = Math.min(duration - (until ?? at), plan.spread)
    const offset = min + Math.floor(draw(state) * (max - min + 1))
    // Check all possible offsets instead of letting an unlucky seed render
    // a program invalid, including a release and another trip at the same tick.
    const first = at + min,
      last = until === undefined ? duration : until + max
    const windows = used.get(id) ?? []
    if (windows.some(([a, b]) => a <= last && first <= b))
      throw Error('同一设备的故障时段重叠，请分开时段或减小随机偏移')
    windows.push([first, last])
    used.set(id, windows)
    const block = 'practice-' + i
    events.push({ at: at + offset, target, type, block, ...(value !== undefined ? { value } : {}) })
    if (until !== undefined && type !== 'open')
      events.push({
        at: until + offset,
        target,
        type: recovery[type],
        block,
        ...(type === 'load' ? { value: 1 } : {}),
      })
  }
  return events.sort((a, b) => a.at - b.at)
}
