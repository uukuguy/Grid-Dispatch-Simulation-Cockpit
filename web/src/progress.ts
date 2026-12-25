import { z } from 'zod'
import type { Listing, Live } from '../../engine/runtime'
import { CommandSchema } from '../../engine/commands'

// Only the UI belongs here. The authoritative grid, events, clock and receipts are saved by Runtime.
const view = z.enum(['scene', 'wiring', 'national', 'all'])
const area = z.string().regex(/^(?:A[0-7]-)?$/)
const lane = z.array(CommandSchema.shape.intent).max(4)
const plans = z.object({
  single: z.boolean(),
  lane: z.union([z.literal(0), z.literal(1)]),
  steps: z.tuple([lane, lane]),
})
const lens = z.object({
  view,
  area,
  expanded: z.boolean().optional(),
  layer: z.enum(['voltage', 'loading', 'pu']).optional(),
  camera: z.object({
    x: z.number().min(-20000).max(20000),
    y: z.number().min(-20000).max(20000),
    k: z.number().min(0.9).max(240),
  }),
})
export const workspaceSchema = z.object({
  view,
  area,
  selected: z.string().min(1).max(120),
  filter: z.object({
    region: z.string().max(80),
    kv: z.string().max(10),
    labels: z.boolean(),
    flows: z.boolean(),
  }),
  plans,
  lens: lens.optional(),
})
export type Workspace = z.infer<typeof workspaceSchema>
export type PlanMemory = Workspace['plans']
export type Lens = z.infer<typeof lens>

export const scopeKey = (actor: string, offline: boolean) => (offline ? 'tide-file' : 'tide-server:' + actor)
export function read(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
export function save(key: string, x: string) {
  try {
    localStorage.setItem(key, x)
    return true
  } catch {
    return false
  }
}
export function resumeTarget(rows: Listing[], actor: string, offline: boolean) {
  const owned = rows.filter((x) => x.owner === actor)
  const id = read(scopeKey(actor, offline)) ?? (!offline && read('tide-server'))
  // A missing/stale pointer must not bury the player's history or open another user's room.
  return owned.find((x) => x.id === id) ?? owned[0]
}
const workspaceKey = (key: string, id: string) => key + ':desk:1:' + id
export function readWorkspace(key: string, id: string): Workspace | undefined {
  try {
    const raw = read(workspaceKey(key, id))
    if (raw) return workspaceSchema.parse(JSON.parse(raw))
  } catch {
    /* Old UI preferences never prevent loading a valid simulation. */
  }
}
export function restoreWorkspace(key: string, o: Live) {
  if (o.mode !== 'practice') return
  const data = readWorkspace(key, o.id)
  if (!data || (!o.areas.length && (data.area || data.view === 'national'))) return
  if (data.area && !o.areas.some((x) => x.id + '-' === data.area)) return
  const selected = data.selected
  const valid = [o.units, o.network.edges, o.network.buses, o.dc, o.sections].some((rows) =>
    rows.some((r) => r.id === selected)
  )
  if (!valid && !/^(?:F|T)?(?:A[1-7]-)?B\d+D\d+/.test(selected)) return
  if (
    data.lens &&
    (data.lens.view !== data.view ||
      data.lens.area !== data.area ||
      (data.view !== 'all' && data.lens.camera.k > 3.6))
  )
    delete data.lens
  return data
}
export function saveWorkspace(key: string, id: string, data: Workspace) {
  return save(workspaceKey(key, id), JSON.stringify(data))
}
