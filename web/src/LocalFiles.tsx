import { display } from './i18n/english'
import { useRef, useState } from 'react'
import { Download, Upload, Database, TriangleAlert } from 'lucide-react'
import type { Listing } from '../../engine/runtime'
import type { LocalSave, ImportSummary } from '../../engine/portable'
import { call, hosted } from './client'
import { readWorkspace, saveWorkspace, scopeKey, workspaceSchema } from './progress'
import './localFiles.css'

const key = scopeKey('local', true)
type TransferProps = {
  rows: Listing[]
  id: string
  persistent: boolean
  busy: boolean
  working: (x: boolean) => void
  refresh: (list: Listing[]) => void
}
export function LocalFiles({ rows, id, persistent, busy, working, refresh }: TransferProps) {
  const input = useRef<HTMLInputElement>(null)
  const [message, show] = useState('')
  const [error, fail] = useState(false)
  const finished = rows.filter((r) => r.phase === 'finished' || r.phase === 'truncated').length
  async function run(action: () => Promise<void>) {
    fail(false)
    working(true)
    try {
      await action()
    } catch (e) {
      show(e instanceof SyntaxError ? '文件无法读取，请使用本地备份文件。' : (e as Error).message)
      fail(true)
    } finally {
      working(false)
    }
  }
  async function download() {
    show('正在整理本机班次和操作记录…')
    const record = await call<LocalSave>('backup-local', id)
    const desks = Object.fromEntries(record.shifts.map((s) => [s.id, readWorkspace(key, s.id)]))
    const blob = new Blob([JSON.stringify({ record, desks })], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = display('潮境-本地备份-') + new Date().toISOString().slice(0, 10) + '.json'
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
    show('已生成 ' + record.shifts.length + ' 个班次的备份。包含票号和操作理由，请妥善保管。')
  }
  async function load(file: File) {
    show('正在核对备份并复算历史操作，大网班次可能需要一些时间…')
    if (file.size > 64 * 1024 * 1024) throw Error('单次备份超过 64 MiB，请使用较小的备份。')
    const data = JSON.parse(await file.text())
    if (!data?.record) throw Error('请选择本地备份文件。单班评价报告无法导入。')
    const result = await call<ImportSummary>('merge-local', undefined, data.record)
    let lost = 0
    for (const episode of result.added) {
      if (!data.desks?.[episode]) continue
      const parsed = workspaceSchema.safeParse(data.desks[episode])
      if (!parsed.success || !saveWorkspace(key, episode, parsed.data)) lost++
    }
    const list = await call<Listing[]>('list')
    const last = list.find((r) => r.id === result.last)
    refresh(list)
    fail(!!(lost || result.failed))
    show(
      '已恢复 ' +
        result.added.length +
        ' 班，跳过已有 ' +
        result.skipped +
        ' 班。' +
        (last && result.added.includes(last.id) ? '上次玩到「' + last.course + '」，可在下方进入。' : '') +
        (result.failed ? '有 ' + result.failed + ' 班未导入。' + result.error : '') +
        (lost ? '有 ' + lost + ' 班未能恢复视角和草案。' : '')
    )
  }
  return (
    <section className="localFiles" aria-label="本地存档">
      <div className="saveState">
        {persistent ? <Database /> : <TriangleAlert className="amber" />}
        <div>
          <strong>{persistent ? '本机自动保存' : '临时存档'}</strong>
          <span>
            {rows.length} 班 · 已交班 {finished} · 三星{' '}
            {new Set(rows.filter((r) => r.stars === 3).map((r) => r.lessonId)).size} 项
          </span>
        </div>
        <div className="saveControls">
          <button className="secondary" disabled={busy || !rows.length} onClick={() => void run(download)}>
            <Download />
            导出备份
          </button>
          <button className="secondary" disabled={busy} onClick={() => input.current?.click()}>
            <Upload />
            导入备份
          </button>
          <input
            type="file"
            hidden
            ref={input}
            aria-label="选择本地备份"
            accept=".json,application/json"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0]
              e.currentTarget.value = ''
              if (file) void run(() => load(file))
            }}
          />
        </div>
      </div>
      <p className={persistent ? '' : 'amber'}>
        {persistent
          ? hosted
            ? '记录保存在当前浏览器和域名下。换设备、换域名或清理数据前请先导出。'
            : '记录保存在当前浏览器。换设备、移动文件或清理数据前请先导出。'
          : '浏览器未开放持久存储，离开前请导出备份。'}
        导入时保留本机同一班次的记录。
      </p>
      {message && (
        <p className={error ? 'amber' : 'mint'} role="status" aria-busy={busy}>
          {message}
        </p>
      )}
    </section>
  )
}
