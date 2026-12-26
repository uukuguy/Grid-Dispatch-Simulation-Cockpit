import { Github, Languages, ArrowUpRight } from 'lucide-react'
import { useLocale, setLocale } from './locale'

export function LanguageSwitch() {
  const english = useLocale() === 'en'
  const title = english ? '切换至简体中文' : 'Switch to English'
  return (
    <button
      type="button"
      className="languageSwitch"
      translate="no"
      lang={english ? 'zh-CN' : 'en'}
      aria-label={title}
      title={title}
      onClick={() => setLocale(english ? 'zh-CN' : 'en')}
    >
      <Languages aria-hidden />
      {english ? '中文' : 'EN'}
    </button>
  )
}

export function Repository({ full = false }: { full?: boolean }) {
  const english = useLocale() === 'en'
  const title = english ? 'Tidal-Grid on GitHub (new tab)' : 'Tidal-Grid 的 GitHub 仓库（新标签页）'
  return (
    <a
      href="https://github.com/uukuguy/Tidal-Grid"
      target="_blank"
      rel="noopener noreferrer"
      className={full ? 'repoLink full' : 'repoLink'}
      aria-label={title}
      title={title}
    >
      <Github aria-hidden />
      {full ? (
        <>
          uukuguy / Tidal-Grid <ArrowUpRight aria-hidden />
        </>
      ) : (
        <span>GitHub</span>
      )}
    </a>
  )
}
