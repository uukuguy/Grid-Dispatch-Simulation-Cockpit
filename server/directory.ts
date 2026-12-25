import { DatabaseSync } from 'node:sqlite'
import { decode } from '../engine/source'
import { directoryQuery, type DirectoryQuery, type DirectoryNode } from '../engine/directory'

/** A read-only projection for a versioned index maintained by an importer.
 * Only the test fixture creates the table. A directory read is not a model
 * import, a state estimate, a dispatch approval or a solver invocation. */
export class IndexedDirectory {
  private find
  private root
  private children
  constructor(
    private db: DatabaseSync,
    private meta: { quality: 'verified' | 'synthetic'; source: string; sourceVersion: string }
  ) {
    const list =
      'SELECT id,name,kind,parent_id,children,buses FROM grid_directory WHERE model_id=? AND version=? AND '
    this.find = db.prepare(list + 'id=?')
    this.root = db.prepare(list + 'parent_id IS NULL LIMIT 2')
    // A contiguous sibling ordinal allows a bounded range scan even when the
    // requested start index is large. It is local to a single frozen version.
    this.children = db.prepare(list + 'parent_id=? AND ordinal>=? AND ordinal<? ORDER BY ordinal')
  }
  read(query: DirectoryQuery) {
    const { model_id, version, node_id, offset, limit } = directoryQuery.parse(query)
    const select = (id: string) => this.find.get(model_id, version, id) as DirectoryNode | undefined
    const roots = node_id ? [] : this.root.all(model_id, version)
    if (!node_id && roots.length !== 1) throw Error('目录缺失或根节点不唯一')
    const node = node_id ? select(node_id) : (roots[0] as DirectoryNode)
    if (!node) throw Error('未找到指定版本的目录节点')
    const path: DirectoryNode[] = [node]
    while (path[0].parent_id !== null) {
      const parent = select(path[0].parent_id)
      if (!parent || path.length >= 32) throw Error('目录祖先链断开或超过层级限制')
      path.unshift(parent)
    }
    const items = this.children.all(model_id, version, node.id, offset, offset + limit)
    return decode('query_grid_directory', query, {
      schema_version: '1.0',
      source: this.meta.source,
      source_version: this.meta.sourceVersion,
      retrieved_at: new Date().toISOString(),
      quality: this.meta.quality,
      request_id: crypto.randomUUID(),
      warnings: this.meta.quality === 'synthetic' ? ['合成目录，仅用于分区加载和定位测试'] : [],
      data: { model_id, version, offset, path, items },
    })
  }
}
