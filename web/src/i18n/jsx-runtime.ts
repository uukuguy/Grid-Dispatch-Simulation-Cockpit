import { jsx as element, jsxs as elements } from 'react/jsx-runtime'
import { present } from './presentation'
export { Fragment, type JSX } from 'react/jsx-runtime'
export const jsx: typeof element = (type, props, key) => element(type, present(type, props), key)
export const jsxs: typeof elements = (type, props, key) => elements(type, present(type, props), key)
