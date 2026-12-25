import { z } from 'zod'
import { CommandSchema } from './commands'
import { CreateSchema, generate } from './scenario'
import { Episode, type Archive } from './episode'
import type { Store } from './runtime'
import { listing } from './runtime'

// A portable save is a tape of player inputs. Never deserialize a foreign grid,
// numerical state, scores, alarms or executable code into the training engine.
const counter = z.number().int().nonnegative()
const id = z.uuid()
const stamp = z.iso.datetime({ offset: true })
const cue = z.union([
  z.tuple([z.literal('to'), counter]),
  z.tuple([z.literal('clock'), z.boolean(), z.number()]),
  z.tuple([z.literal('order'), CommandSchema, stamp]),
  z.tuple([z.literal('finish')]),
  z.null(),
])
const sheet = z
  .object({
    id,
    updated: stamp,
    options: CreateSchema.refine((c) => c.mode === 'practice'),
    modelVersion: z.string(),
    rulesVersion: z.string(),
    trainingVersion: z.enum(['practice-tier-1', 'practice-tier-2']).optional(),
    parent: z.object({ id, version: counter }).strict().optional(),
    time: counter,
    phase: z.enum(['running', 'paused', 'finished', 'truncated', 'exception']),
    tape: z.array(cue).min(1),
  })
  .strict()
const collection = z
  .object({
    format: z.literal('tidal-grid/local-1'),
    last: id,
    shifts: z.array(sheet).min(1),
  })
  .strict()
export type PortableShift = z.infer<typeof sheet>
export type LocalSave = z.infer<typeof collection>

export function recordShift(a: Archive, updated: string): PortableShift {
  if (a.scenario.opts.mode !== 'practice') throw Error('仅可备份本机练习')
  // The next unread frame is either produced by advancing time, or by one of
  // the explicit inputs below. A step can emit multiple frames at the same second.
  const tape = a.frames.map((f, i): z.infer<typeof cue> => {
    if (!i) return null
    if (f.s.t > a.frames[i - 1].s.t) return ['to', f.s.t]
    const item = f.log[0]
    if (item?.kind === 'clock') return ['clock', f.s.phase === 'running', f.s.speed]
    // Ending a shift cancels pending orders before logging the final clock frame.
    if (item?.kind === 'finish' || (item?.receipt?.status === 'failed' && a.frames[i - 1].s.pending.length))
      return ['finish']
    if (item?.receipt) return ['order', item.receipt.command, item.receipt.wall]
    return null
  })
  const last = a.frames.at(-1)!.s
  return {
    id: a.id,
    updated,
    options: a.scenario.opts,
    parent: a.parent,
    modelVersion: a.scenario.model.version,
    rulesVersion: a.scenario.config.version,
    trainingVersion: a.scenario.training?.version === 'practice-tier-2' ? 'practice-tier-2' : undefined,
    time: last.t,
    phase: last.phase,
    tape,
  }
}
export function playShift(record: PortableShift, parent?: Archive) {
  const { options, id, tape } = record
  if (options.mode !== 'practice') throw Error('只能载入练习')
  let episode: Episode
  if (record.parent) {
    if (!parent || parent.id !== record.parent.id) throw Error('缺少分支的原始班次')
    const base = new Episode(parent.scenario, parent.id, parent.frames, parent.parent)
    episode = base.restore(record.parent.version, id)
  } else {
    const sc = generate(options)
    // Tapes written before the duty risk clock did not include a training version.
    // Preserve their original course conditions while replaying the same inputs.
    if (record.trainingVersion !== 'practice-tier-2') {
      sc.training.version = 'practice-tier-1'
      if (!sc.course.challenge) sc.training.riskSeconds = undefined
      // A pre-regulator shift restored from tape must offer exactly the same
      // controls as its frozen IndexedDB counterpart, including in branches.
      for (const unit of sc.model.generators) delete unit.voltageControl
    }
    episode = new Episode(sc, id)
  }
  const s = episode.scenario
  if (
    s.model.version !== record.modelVersion ||
    s.config.version !== record.rulesVersion ||
    s.opts.course !== options.course ||
    s.opts.model !== options.model ||
    s.opts.mode !== 'practice'
  )
    throw Error('演练模型或规则版本不兼容')
  while (episode.frames.length < tape.length) {
    const at = episode.frames.length
    const step = tape[at]
    if (!step) throw Error('缺少演练输入 · v' + at)
    switch (step[0]) {
      case 'to':
        if (step[1] > s.config.duration) throw Error('超出班次时长')
        episode.advance(step[1] - episode.s.t)
        break
      case 'clock':
        episode.setClock(step[1], step[2])
        break
      case 'order':
        episode.command(step[1], 'local', step[2])
        break
      case 'finish':
        episode.finish()
        break
    }
    if (episode.frames.length === at) throw Error('记录中有重复或无效操作')
  }
  if (
    episode.frames.length !== tape.length ||
    episode.s.t !== record.time ||
    episode.s.phase !== record.phase
  )
    throw Error('备份时间轴与当前计算不一致，请使用原版本恢复')
  return episode
}

export async function exportLocal(store: Store, last: string): Promise<LocalSave> {
  const shifts: PortableShift[] = []
  for (const row of await store.list('local')) {
    const r = await store.read(row.id)
    if (!r || r.owner !== 'local') throw Error('本地记录不可用')
    shifts.push(recordShift(r.archive, row.updated))
  }
  return { format: 'tidal-grid/local-1', last, shifts }
}
export type ImportSummary = { added: string[]; skipped: number; failed: number; error?: string; last: string }
export async function mergeLocal(store: Store, raw: unknown): Promise<ImportSummary> {
  const parsed = collection.safeParse(raw)
  if (!parsed.success) throw Error('无法识别的备份，请选择从复盘档案导出的本地备份文件')
  const { shifts, last } = parsed.data
  const queue = new Map(shifts.map((s) => [s.id, s]))
  if (queue.size !== shifts.length || !queue.has(last)) throw Error('备份中有重复或缺失的班次')
  const local = new Set((await store.list('local')).map((r) => r.id))
  const result: ImportSummary = { added: [], skipped: 0, failed: 0, last }
  // Keep existing local history untouched. Write each verified shift atomically,
  // and load parents on demand instead of keeping every 50k-bus grid in memory.
  while (queue.size) {
    const count = queue.size
    for (const [id, s] of queue) {
      if (local.has(id)) {
        queue.delete(id)
        result.skipped++
        continue
      }
      if (s.parent && !local.has(s.parent.id) && queue.has(s.parent.id)) continue
      queue.delete(id)
      try {
        const parent = s.parent ? (await store.read(s.parent.id))?.archive : undefined
        const ep = playShift(s, parent)
        const row = { ...listing({ ep, owner: 'local', reviews: [], saved: 0 }), updated: s.updated }
        await store.write(row, { archive: ep.archive(), owner: 'local', reviews: [] }, 0)
        local.add(id)
        result.added.push(id)
      } catch (err) {
        result.failed++
        result.error ??= err instanceof Error ? err.message : '未能恢复该班次'
      }
    }
    if (queue.size === count) {
      result.failed += count
      result.error ??= '无法确定分支顺序'
      break
    }
  }
  return result
}
