// IndexedDB keeps frozen scenarios, including their display copy. A replay can
// combine an old caption with new UI text. Adapt only those captions at render
// time. Never upgrade the saved inputs, measured frames or command tape.
const aliases: Record<string, string> = {
  国调视图: '经营区总览',
  在国调查看: '在经营区总览查看',
  国调席: '总调度席',
  国调: '总调度席',
  省调席: '区域调度席',
  省调: '区域调度席',
  地调: '片区调度席',
  临海地区网: '临海片区电网',
  省间主变: '联络主变',
  省间: '跨区',
  省内: '区内',
  本省: '本区',
  八省: '八区',
  省网: '电网',
}
const legacy = new RegExp(
  Object.keys(aliases)
    .sort((a, b) => b.length - a.length)
    .join('|'),
  'g'
)

export function archiveCaption(text: string) {
  return /省|国调|地调|临海地区网/.test(text) ? text.replace(legacy, (key) => aliases[key]) : text
}

// Keep the original array in the common case, including every React child,
// event handler and ref. The Chinese path needs no joining or word splitting.
export function archiveChildren(value: unknown): unknown {
  if (typeof value === 'string') return archiveCaption(value)
  if (!Array.isArray(value)) return value
  let copy: unknown[] | undefined
  for (let i = 0; i < value.length; i++) {
    const label = archiveChildren(value[i])
    if (label !== value[i]) {
      copy ??= value.slice() as unknown[]
      copy[i] = label
    }
  }
  return copy ?? value
}
