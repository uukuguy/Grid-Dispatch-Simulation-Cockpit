import { tiers, type Tier } from '../engine/difficulty'
import { Episode } from '../engine/episode'
import { mission } from '../engine/mission'
import { initialStates, portfolio } from '../engine/model'
import { courses, generate, type Create } from '../engine/scenario'

export type BriefBook = {
  phrases: [string, string][]
  choices: Record<string, [number[], number[]]>
}

// Run in the build, never in the player's UI or live solver. The synthetic
// presets share one measured starting state per model/snapshot. The first
// disturbance and all seeded choices happen after that state. Store only public
// stage labels and star descriptions, never schedules, readings or solutions.
export function compileBriefings(): BriefBook {
  const phrases: BriefBook['phrases'] = [],
    choices: BriefBook['choices'] = {}
  const ids = new Map<string, number>()
  function phrase(a: string, b: string) {
    const key = a + '\0' + b
    if (!ids.has(key)) ids.set(key, phrases.push([a, b]) - 1)
    return ids.get(key)!
  }
  for (const { id: model } of portfolio)
    for (const { id: snapshot } of initialStates) {
      const entries = courses.filter((c) => c.models.includes(model))
      const options = (course: string, tier: Tier): Create => ({
        model,
        snapshot,
        course,
        tier,
        mode: 'practice',
        seed: 20261224,
      })
      const start = new Episode(generate(options(entries[0].id, 'standard')), 'briefing')
      for (const { id } of entries)
        for (const tier of tiers) {
          const scenario = generate(options(id, tier), {}, start.grid)
          const goals = mission(
            { scenario, exam: false, grid: start.grid, frames: start.frames, s: start.s },
            0
          )!
          choices[[model, snapshot, id, tier].join('/')] = [
            goals.progress.list.map(({ id, title }) => phrase(id, title)),
            goals.items.map(({ title, description }) => phrase(title, description)),
          ]
        }
    }
  return { phrases, choices }
}
