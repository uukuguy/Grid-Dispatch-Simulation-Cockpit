import { assetNames, searchKey } from '../../../engine/assetNames'
import regions from '../../../data/areas.json'
import missions from './missions.en.json'
import controls from './interface.en.json'
import operations from './operations.en.json'
import { locale } from './locale'
import { archiveCaption } from './archiveCaptions'

// Chinese is also the language of existing saves, training rules and service
// responses. Translate public display strings only, after scoring and filtering.
const labels = new Map([
  ...assetNames,
  ...Object.entries(missions),
  ...Object.entries(controls),
  ...Object.entries(operations),
])
for (const { name } of regions) {
  const place = labels.get(name)!
  labels.set(name + '区域调度席', place + ' Regional Dispatch')
  labels.set(name + '区域席', place + ' desk')
  labels.set(name + '电网', place + ' grid')
  labels.set(name + '电网沙盘', place + ' terrain')
  labels.set(name + '交换详情', place + ' interchange details')
  labels.set(name + '负荷', place + ' demand')
  labels.set(name + '电网量测', place + ' readings')
  labels.set(name + '电网量测与相邻通道', place + ' readings and ties')
  labels.set(name + '区域任务', place + ' missions')
  labels.set(name + '区域演练', place + ' shift')
  labels.set(name + '区域任务 ·', place + ' missions ·')
  labels.set(name + '区域任务，保留难度与电网范围', place + ' missions. Keep difficulty and grid scope.')
  labels.set(name + '协同调度', place + ' support')
  labels.set(name + '仅监视', place + ' view only')
  labels.set(name + '协同', place + ' support')
}
// Objectives in the engine put the device before the action.
for (const [name, alias] of assetNames) {
  labels.set(name + '投入', 'Connect ' + alias)
  labels.set(name + '恢复供电', 'Restore supply to ' + alias)
  labels.set(name + '保持在运且负载率 ≤', 'Keep ' + alias + ' online at ≤')
  labels.set('除' + name + '外合计增发', 'Gain excluding ' + alias)
  labels.set(name + '已投入', alias + ' online')
  labels.set(name + '未投入', alias + ' offline')
  labels.set(name + '有电', alias + ' energized')
  labels.set(name + '待恢复', alias + ' offline')
}
const punctuation: Record<string, string> = {
  '。': '.',
  '，': ',',
  '、': ',',
  '「': '“',
  '」': '”',
  '（': '(',
  '）': ')',
  '：': ' · ',
  '？': '?',
}
const localized = /[\p{Script=Han}，。、「」（）：？]/u

// Generated telemetry, objective and rule messages interleave asset names,
// fixed phrases, IDs and live numbers. Match the longest phrase first so a
// full mission brief always takes precedence over a station inside its name.
const starts = new Map<string, string[]>()
for (const key of labels.keys()) {
  const first = key[0]
  if (!starts.has(first)) starts.set(first, [])
  starts.get(first)!.push(key)
}
for (const entries of starts.values()) entries.sort((a, b) => b.length - a.length)

function phrase(text: string) {
  const direct = labels.get(text)
  if (direct) return direct
  // Every inserted name, number and version comes from the original observation.
  const source = text
    .replace(/^第 (\d+(?:\.\d+)?) 秒$/, 'At $1 s')
    .replace(/ (\d+)区 (\d+)号/g, ' Zone $1 Bus $2')
    .replace(/ (\d+)区主变/g, ' Zone $1 Transformer')
    .replace(/(\d+) 群/g, 'group $1')
    .replace(/首个扰动 (\d+) 秒内确认/g, 'Acknowledge the first alarm within $1 s')
    .replace(/后续扰动 (\d+) 秒内确认/g, 'Acknowledge the follow-up within $1 s')
    .replace(/二次跳闸 (\d+) 秒内确认/g, 'Acknowledge the second trip within $1 s')
    .replace(/查看全部(?:阶段目标 ·)? (\d+) 项/g, 'See all $1 objectives')
    .replace(/(\d[\d,]*) 母线/g, '$1 buses')
    .replace(/(\d+) 项$/g, '$1 items')
    .replace(/(\d+) 倍速/g, '$1× speed')
    .replace(/添加第\s*(\d+)\s*条调度指令/g, 'Add order $1')
    .replace(/(^|推演)方案 ([AB])(?= |$)/g, '$1Plan $2')
    .replace(/(总调度席|区域调度席|片区调度席)任务$/, '$1 mission')
    .replace(/^(跟班|标准|极限)档/, '$1')
    .replace(/(\d+) 线$/g, 'Feeder $1')
    .replace(
      /第\s*(\d+)\s*令(前移|后移)/g,
      (_, n, dir) => 'Move order ' + n + (dir === '前移' ? ' up' : ' down')
    )
    .replace(
      /(定位|移除|删除)第\s*(\d+)\s*令/g,
      (_, verb, n) => (verb === '定位' ? 'Locate' : 'Remove') + ' order ' + n
    )
  let out = ''
  let afterPhrase = false
  for (let i = 0; i < source.length;) {
    const key = starts.get(source[i])?.find((k) => source.startsWith(k, i))
    const part = key ? labels.get(key)! : (punctuation[source[i]] ?? source[i])
    if ((afterPhrase || key) && out && !/[\s(“/]$/.test(out) && !/^[\s,.)%”!?/]/.test(part)) out += ' '
    out += part
    afterPhrase = !!key || source[i] === '，' || source[i] === '。' || source[i] === '、'
    i += key?.length ?? 1
  }
  return out
}
export function english(text: string): string {
  if (!localized.test(text)) return text
  text = archiveCaption(text)
  const core = text.trim()
  const index = text.indexOf(core)
  return text.slice(0, index) + phrase(core) + text.slice(index + core.length)
}
export function display(text: string) {
  return locale() === 'en' ? english(text) : archiveCaption(text)
}
export function matches(query: string, ...labels: string[]) {
  const needle = searchKey(archiveCaption(query))
  return (
    !needle ||
    labels.some(
      (s) => searchKey(archiveCaption(s)).includes(needle) || searchKey(english(s)).includes(needle)
    )
  )
}
