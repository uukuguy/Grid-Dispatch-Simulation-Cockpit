// Training desks for the synthetic network. Every exercise owns one set of
// authorizations for the whole episode, including delay, validation and replay.
// A map change never grants additional controls.
export type Authority = {
  lead: string
  label: string
  desks: string[]
  joint: boolean
  prefix: string
  multiplier: number
}
export function ownerOf(id: string) {
  // All distribution feeder and transformer IDs embed their parent zone.
  if (/^(D\d|X\d|TU\d|U\d)/.test(id)) return 'N'
  return id.match(/^(?:T|F)?(A\d+)-/)?.[1] ?? 'A0'
}
export function canDispatch(authority: Authority | undefined, id: string) {
  return !authority?.joint || authority.desks.includes(ownerOf(id))
}
export function blocked(authority: Authority | undefined, id: string) {
  return canDispatch(authority, id)
    ? ''
    : '超出本席调度范围 · ' + (ownerOf(id) === 'N' ? '总调度席管辖' : '其他区域调度席管辖')
}
