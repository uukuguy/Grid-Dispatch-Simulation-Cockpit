import type { Scenario } from './scenario'

// Keep the explanation in the report on the same unrounded scale as the
// evaluator. Only the combined safety score is rounded and clipped to 0…100.
export function safetyPenalties(
  m: { heatPenalty: number; voltagePenalty: number; exchange: number; reserve: number; outage: number },
  cfg: Scenario['config']['scoring']
) {
  return {
    thermal: m.heatPenalty / cfg.thermalSeconds,
    voltage: m.voltagePenalty / cfg.voltageSeconds,
    exchange: m.exchange / cfg.exchangeSeconds,
    reserve: m.reserve / cfg.reserveSeconds,
    outage: m.outage / cfg.outageSeconds,
  }
}
