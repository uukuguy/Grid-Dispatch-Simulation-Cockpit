import { z } from 'zod'
import type { Grid } from './model'

// Browsing a model does not confer dispatch rights. IDs are opaque, and the
// directory is pinned to the same model/version throughout a navigation.
const key = z.string().trim().min(1).max(120)
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const model = { model_id: key, version: key }
export const directoryQuery = z
  .object({
    ...model,
    node_id: key.optional(),
    offset: count,
    limit: z.number().int().min(1).max(256),
  })
  .strict()
const node = z
  .object({
    id: key,
    name: z.string().min(1).max(160),
    kind: z.enum(['national', 'region', 'province', 'city', 'station', 'feeder', 'bus']),
    parent_id: key.nullable(),
    children: count,
    buses: count,
  })
  .strict()
  .refine((n) =>
    n.kind === 'bus' ? n.children === 0 && n.buses === 1 : n.children > 0 && n.buses >= n.children
  )
export const directoryPage = z
  .object({
    ...model,
    path: z.array(node).min(1).max(32),
    offset: count,
    items: z.array(node).max(256),
  })
  .strict()
export type DirectoryQuery = z.infer<typeof directoryQuery>
export type DirectoryPage = z.infer<typeof directoryPage>
export type DirectoryNode = z.infer<typeof node>
export function checkDirectory(query: DirectoryQuery, page: DirectoryPage) {
  const { path, items, offset } = page
  const focus = path[path.length - 1]
  if (
    page.model_id !== query.model_id ||
    page.version !== query.version ||
    offset !== query.offset ||
    (query.node_id ? focus.id !== query.node_id : path.length !== 1)
  )
    throw Error('目录版本、节点或分页不匹配')
  let prior: DirectoryNode | undefined
  const seen = new Set<string>()
  for (const part of path) {
    if (
      part.parent_id !== (prior?.id ?? null) ||
      seen.has(part.id) ||
      (prior && (prior.kind === 'bus' || part.buses > prior.buses - prior.children + 1))
    )
      throw Error('目录上级路径或节点汇总无效')
    prior = part
    seen.add(part.id)
  }
  if (items.length !== Math.min(query.limit, focus.children - offset)) throw Error('目录分页数量不一致')
  let buses = 0
  for (const child of items) {
    if (child.parent_id !== focus.id || seen.has(child.id)) throw Error('目录子项越界或重复')
    seen.add(child.id)
    buses += child.buses
  }
  if (
    focus.children > 0 &&
    (buses + focus.children - items.length > focus.buses ||
      (items.length === focus.children && buses !== focus.buses))
  )
    throw Error('目录母线数不一致')
}

// Source adapter for the existing exercises. No inferred city hierarchy is
// assigned to these data. Production inputs can include those tiers explicitly.
export function demoDirectory(grid: Grid, query: DirectoryQuery): DirectoryPage {
  const objects = new Map<string, DirectoryNode>()
  const children = new Map<string, string[]>()
  function add(id: string, name: string, kind: DirectoryNode['kind'], parent_id: string | null) {
    if (objects.has(id)) throw Error('目录标识重复')
    const row = { id, name, kind, parent_id, children: 0, buses: 0 }
    objects.set(id, row)
    if (parent_id) {
      objects.get(parent_id)!.children++
      if (!children.has(parent_id)) children.set(parent_id, [])
      children.get(parent_id)!.push(id)
    }
    return id
  }
  const joint = !!grid.model.areas.length
  const root = add('@root', grid.profile.name, joint ? 'national' : 'province', null)
  const areas = new Map(grid.model.areas.map((a) => [a.name, add('@' + a.id, a.name, 'province', root)]))
  for (const i of grid.main.buses) {
    const b = grid.buses[i]
    add('@' + b.id, b.name, 'station', areas.get(b.region) ?? root)
  }
  for (const g of grid.groups.values()) if (g.zone) add('@' + g.id, g.id, 'feeder', '@' + g.zone)
  for (const b of grid.buses) {
    let k: string | null = add(b.id, b.name, 'bus', '@' + (b.group === 'core' ? b.id : b.group))
    while (k !== null) {
      const row: DirectoryNode = objects.get(k)!
      row.buses++
      k = row.parent_id
    }
  }
  const id = query.node_id ?? root
  const path: DirectoryNode[] = []
  let cursor: string | null = id
  while (cursor !== null) {
    const row: DirectoryNode | undefined = objects.get(cursor)
    if (!row) throw Error('目录节点不存在')
    path.unshift(row)
    cursor = row.parent_id
  }
  const { model_id, version, offset, limit } = query
  return {
    model_id,
    version,
    offset,
    path,
    items: (children.get(id) ?? []).slice(offset, offset + limit).map((k) => objects.get(k)!),
  }
}
