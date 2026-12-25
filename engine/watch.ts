import type { Episode } from './episode'
import { mission } from './mission'

// One press advances exactly the ordinary AC boundaries, until the operator
// has a reason to look again. Do not scan or return the private script.
export function watch(ep: Episode) {
  if (!ep.canWatch || ep.s.phase !== 'paused') throw Error('仅在支持值守的练习暂停时可用')
  let cursor = ep.s.v + 1
  const before = mission(ep)
  const budget = before?.budget
  // Land on, rather than jump over, a risk allowance or 30-second hold.
  const left = budget && budget.exposed ? budget.riskSeconds - budget.exposure : 0
  const remaining = before?.dispatched && !budget?.exposed ? before.required - before.hold : 0
  const timeout = Math.min(60, left > 0 ? left : Infinity, remaining > 0 ? remaining : Infinity)
  ep.advance(timeout, () => {
    while (cursor < ep.frames.length) if (ep.frames[cursor++].log.length) return true
    if (!budget || !before) return false
    const status = mission(ep)
    return status?.budget?.exposed !== budget.exposed || status?.items[1].done !== before.items[1].done
  })
}
