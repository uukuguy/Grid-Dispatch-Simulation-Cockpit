import { Episode, type Archive, type Frame } from '../engine/episode'
import { isDeepStrictEqual } from 'node:util'

// Compare persisted JSON (without wall-clock timing). Do not print snapshots
// or hidden instructor inputs if verification fails.
function canonical(frame: Frame) {
  return JSON.parse(
    JSON.stringify(frame, (key, value) => {
      if (key === 'wall') return undefined
      if (key === 'summary') return { ...value, elapsed: undefined }
      return value
    })
  )
}
export function reproduce(archive: Archive) {
  const { scenario, id, frames, parent } = archive
  if (!frames.length || !frames.every((f, i) => f.s.v === i)) throw Error('归档版本不连续')
  let ep: Episode
  let start = 0
  if (parent) {
    // Child archives include the inherited prefix. Recreate the fork,
    // including the remainder of an in-flight event boundary.
    const anchor = frames.find((f) => f.s.v > parent.version && f.log.some((l) => l.kind === 'branch'))
    if (!anchor) throw Error('找不到分支来源')
    const base = new Episode(scenario, parent.id, frames.slice(0, parent.version + 1))
    ep = base.restore(parent.version, id, anchor.scheduled ?? [])
    start = parent.version + 1
  } else ep = new Episode(scenario, id)
  const compare = (i: number) => {
    if (!frames[i] || !ep.frames[i] || !isDeepStrictEqual(canonical(frames[i]), canonical(ep.frames[i])))
      throw Error('复算结果与存档不一致 · v' + i)
  }
  for (let i = start; i < ep.frames.length; i++) compare(i)
  while (ep.frames.length < frames.length) {
    const index = ep.frames.length
    const f = frames[index],
      item = f.log[0]
    if (f.s.t > ep.s.t) ep.advance(f.s.t - ep.s.t)
    else if (item?.kind === 'clock') ep.setClock(f.s.phase === 'running', f.s.speed, true)
    else if (item?.kind === 'finish' || (item?.receipt?.status === 'failed' && ep.s.pending.length))
      ep.finish()
    else if (item?.receipt) ep.command(item.receipt.command, item.receipt.actor)
    else if (f.scheduled?.length === 1) ep.inject(f.scheduled[0])
    else throw Error('缺少可复算的输入记录 · v' + index)
    if (ep.frames.length === index) throw Error('复算没有推进 · v' + index)
    for (let i = index; i < ep.frames.length; i++) compare(i)
  }
  return { ep, from: start, checked: frames.length - start }
}
