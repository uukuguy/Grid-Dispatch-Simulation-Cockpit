import { jsxDEV as element } from 'react/jsx-dev-runtime'
import { present } from './presentation'
export { Fragment, type JSX } from 'react/jsx-dev-runtime'
export const jsxDEV: typeof element = (type, props, ...rest) => element(type, present(type, props), ...rest)
