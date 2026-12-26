import { Calculator } from 'lucide-react'
import type { Report } from '../../engine/evaluation'
import { safetyPenalties } from '../../engine/scoring'
import { num } from './ui'
import { locale } from './i18n/locale'

const labels = {
  thermal: '热过载',
  voltage: '电压越限',
  exchange: '交换越限',
  reserve: '备用不足',
  outage: '失供',
}
const factors = Object.keys(labels) as (keyof typeof labels)[]
export function safetyHint(r: Report) {
  if (r.scores.safety === null) return r.metrics.unknownFrames ? '电气状态待核实' : '暂无可评分时段'
  const penalties = safetyPenalties(r.metrics, r.scoring)
  const measured = factors.filter((k) => penalties[k] > 0).sort((a, b) => penalties[b] - penalties[a])
  if (!measured.length) return '未发生安全扣分'
  return measured
    .slice(0, 2)
    .map((k) => labels[k] + ' ' + r.metrics[k] + ' s')
    .join(' · ')
}

export function ScoreDetails({ report: r }: { report: Report }) {
  const m = r.metrics
  const en = locale() === 'en'
  const cfg = r.scoring
  const penalties = safetyPenalties(m, cfg)
  const violations = r.conditions.filter((f) => f.verdict === '不符合')
  const loss = r.curve.at(-1)!.knownUnserved
  const noData = m.unknownFrames ? '存在未核实的电气状态，暂不评分。' : '尚无可评价的仿真时段。'
  const s1 = cfg.version === 'training-S1'
  const responseRule = s1 ? '首个告警到首次执行响应' : '首个告警到首次有效调度改变'
  return (
    <details className="scoreDetails">
      <summary>
        <Calculator size={15} />
        <b>评分怎么算</b>
        <span>四项独立 · — 表示未评分</span>
      </summary>
      <div>
        <section>
          <b>已建模安全</b>
          {r.scores.safety === null ? (
            <p>{noData}</p>
          ) : (
            <>
              <p>从 100 分扣除以下各项。越限越久，扣分越多。热过载与电压还看越限幅度。</p>
              <ul>
                {factors.map((key) => (
                  <li key={key}>
                    <span>{labels[key]}</span>
                    <strong>{penalties[key] ? '−' + num(penalties[key] * 100, 2) : '0'}</strong>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
        <section>
          <b>教学合规</b>
          <p>
            {r.scores.compliance === null
              ? '没有可判定的教学条款。'
              : en
                ? `100 − ${violations.length} confirmed breaches × ${cfg.rulePoints} points`
                : `100 − ${violations.length} 项确认违规 × ${cfg.rulePoints} 分`}
          </p>
          {violations.length > 0 && (
            <small>{[...new Set(violations.map((v) => v.rule.id))].join(' · ')} · 查看规则证据</small>
          )}
        </section>
        <section>
          <b>供电恢复</b>
          <p>
            {m.unknownFrames
              ? noData
              : !m.worst
                ? '全程没有失供，无需计算恢复率。'
                : en
                  ? `100 × (1 − ${num(loss, 2)} MW at handover / ${num(m.worst, 2)} MW peak)`
                  : `100 ×（1 − 末态失供 ${num(loss, 2)} MW / 峰值 ${num(m.worst, 2)} MW）`}
          </p>
        </section>
        <section>
          <b>处置效率</b>
          <p>
            {!r.coverage || m.unknownFrames
              ? noData
              : !r.windows.length
                ? '本班没有告警，无法计算响应时间。'
                : m.response != null
                  ? '100 × (1 − ' + m.response + ' s / ' + cfg.responseSeconds + ' s)'
                  : r.scores.efficiency === null
                    ? '未观察到响应，计分时限尚未到。'
                    : en
                      ? `No qualifying response within ${cfg.responseSeconds} s. Score 0.`
                      : `${cfg.responseSeconds} 秒内没有有效响应，计 0 分。`}
          </p>
          <small>
            {responseRule}
            {!s1 && '。只确认告警不计入响应。'}
          </small>
        </section>
      </div>
      <small>分项结果四舍五入，范围为 0 到 100。明细显示近似值。</small>
    </details>
  )
}
