import { useEffect, useState } from 'react'
import { ChevronUp } from 'lucide-react'
import { difficulty, tiers, tierNames, type Tier } from '../../engine/difficulty'
import type { Course } from '../../engine/scenario'
import type { Listing } from '../../engine/runtime'
import { call } from './client'
import './difficulty.css'

export function useRecords(actor: string, tier: Tier) {
  const [scores, set] = useState<Listing[]>([])
  useEffect(() => {
    let active = true
    void call<Listing[]>('list')
      .then((rows) => {
        if (active) set(rows.filter((r) => r.owner === actor))
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [actor])
  const best: Record<string, number> = {}
  for (const row of scores) {
    if (row.lessonId && row.stars && (row.tier ?? 'standard') === tier)
      best[row.lessonId] = Math.max(best[row.lessonId] ?? 0, row.stars)
  }
  return best
}
export function Difficulty({
  course,
  tier,
  choose,
}: {
  course: Course
  tier: Tier
  choose: (t: Tier) => void
}) {
  const { hold, response, orders, riskSeconds } = difficulty(course, tier)
  const text =
    tier === 'expert'
      ? '追加跳闸与遥测中断 · ' + response + ' 秒内确认 · 限 ' + orders + ' 令'
      : tier === 'guided'
        ? course.challenge
          ? '无追加变故 · 双倍风险时限'
          : '首个扰动暂停接管 · 默认 1×'
        : course.challenge
          ? '局号决定后续扰动'
          : '按原场景自主值守'
  return (
    <section className="tierField">
      <div className="tierSelect" role="group" aria-label="练习难度">
        {tiers.map((t, i) => (
          <button key={t} onClick={() => choose(t)} aria-pressed={tier === t} data-tier={t}>
            <span aria-hidden="true">
              {Array.from({ length: i + 1 }, (_, j) => (
                <ChevronUp key={j} strokeWidth={3} />
              ))}
            </span>
            {tierNames[t]}
          </button>
        ))}
      </div>
      <small>
        {text} · 复稳 {hold} 秒{!course.challenge && ' · 风险限 ' + riskSeconds + ' 秒'}
      </small>
    </section>
  )
}
