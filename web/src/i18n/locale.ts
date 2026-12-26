import { useSyncExternalStore } from 'react'

// The bootstrap chooses the locale before the app, CSS and solver arrive.
// It is a browser preference, never a field in an episode, backup or request.
export type Locale = 'zh-CN' | 'en'
let current: Locale =
  typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en' : 'zh-CN'
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export const locale = () => current
export function useLocale() {
  return useSyncExternalStore(subscribe, locale)
}
export function setLocale(next: Locale) {
  if (current === next) return
  current = next
  document.documentElement.lang = next
  document.title =
    next === 'en'
      ? 'Tidal Grid · Public Beta · Power Grid Dispatch Simulator'
      : '潮境 · 试玩版 · 电网调度模拟驾驶舱'
  try {
    localStorage.setItem('tide-language', next)
  } catch {
    // Private tabs and local files may only retain the in-memory preference.
  }
  const link = new URL(location.href)
  if (link.searchParams.has('lang')) {
    link.searchParams.set('lang', next === 'en' ? 'en' : 'zh')
    try {
      history.replaceState(history.state, '', link)
    } catch {
      // Some browsers restrict history changes for file: URLs.
    }
  }
  for (const notify of listeners) notify()
}
