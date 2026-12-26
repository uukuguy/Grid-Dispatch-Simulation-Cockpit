import { Fragment } from 'react'
import { english } from './english'
import { locale } from './locale'
import { archiveCaption, archiveChildren } from './archiveCaptions'

const captions = ['title', 'aria-label', 'aria-description', 'aria-valuetext', 'alt', 'placeholder'] as const

// Adjacent JSX text and interpolated numbers form one message. Preserve
// component slots (icons, links, inputs) and their relative positions.
function caption(value: unknown): unknown {
  if (typeof value === 'string') return english(value)
  if (!Array.isArray(value)) return value
  const children = value.slice()
  for (let i = 0; i < children.length; i++) {
    if (Array.isArray(children[i])) {
      children[i] = caption(children[i])
    } else if (typeof children[i] === 'string' || typeof children[i] === 'number') {
      let end = i + 1
      while (typeof children[end] === 'string' || typeof children[end] === 'number') end++
      const source = children.slice(i, end).join('')
      const translated = english(source)
      if (translated !== source) {
        children[i] = translated
        children.fill(null, i + 1, end)
      }
      i = end - 1
    }
  }
  return children
}

// A small JSX adapter shared by development and production. It runs before
// React creates a native element. No DOM rewriting, per-label subscriptions,
// or extra elements on the map. Props for custom components, values, data-*,
// IDs and events pass through untouched. Mark free-form text translate="no".
export function present(type: unknown, input: unknown, language = locale()) {
  if ((typeof type !== 'string' && type !== Fragment) || !input) return input
  const props = input as Record<string, unknown>
  if (props.translate === 'no') return props
  const translate = language === 'en' ? english : archiveCaption
  let result = props
  for (const key of captions) {
    if (typeof props[key] !== 'string') continue
    const translated = translate(props[key])
    if (translated !== props[key]) {
      if (result === props) result = { ...props }
      result[key] = translated
    }
  }
  if (props.children != null && type !== 'textarea') {
    const children = language === 'en' ? caption(props.children) : archiveChildren(props.children)
    if (children !== props.children) return { ...result, children }
  }
  return result
}
