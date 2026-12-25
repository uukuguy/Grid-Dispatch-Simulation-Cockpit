import type { Observation } from './episode'
import type { Intent } from './commands'
import { canDispatch } from './authority'

// A transfer is a convenience for drafting two independent set points, not a
// shortcut in the solver. Match *targets* exactly, allowing for unlike ramps.
export function availableUnits(o: Observation, steps: Intent[]) {
  if (steps.some((i) => i.kind === 'agc')) return []
  return o.units.filter(
    (u) =>
      canDispatch(o.authority, u.id) &&
      u.online &&
      u.connected &&
      !u.lock &&
      !(o.agc.enabled && o.agc.weights[u.id] > 0) &&
      !o.pending.some((a) => a.command.intent.target === u.id || a.command.intent.kind === 'agc') &&
      !steps.some((i) => i.kind === 'generator' && i.target === u.id)
  )
}
export function allocation(o: Observation, steps: Intent[], from: string, to: string) {
  if (!from || !to || from === to || steps.length > 2) return
  const units = availableUnits(o, steps)
  const a = units.find((u) => u.id === from),
    b = units.find((u) => u.id === to)
  if (!a || !b) return
  const max = Math.floor(Math.min(a.target - a.min, b.cap - b.target) + 1e-7)
  if (max < 1) return
  return {
    a,
    b,
    max,
    targets(amount: number, upFirst: boolean): Extract<Intent, { kind: 'generator' }>[] {
      if (!Number.isInteger(amount) || amount < 1 || amount > max) throw Error('转移量超出当前可调范围')
      const down: Intent = { kind: 'generator', target: a.id, mw: a.target - amount }
      const up: Intent = { kind: 'generator', target: b.id, mw: b.target + amount }
      return upFirst ? [up, down] : [down, up]
    },
  }
}
