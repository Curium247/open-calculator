import katex from 'katex'
import { memo, useMemo } from 'react'

const cache = new Map<string, string>()

export function renderTex(latex: string, display = false): string {
  const key = (display ? 'd' : 'i') + latex
  const hit = cache.get(key)
  if (hit !== undefined) return hit
  const html = katex.renderToString(latex, {
    displayMode: display, throwOnError: false, output: 'html', strict: false,
    // Only the data attributes our own renderer emits; never links, images or styles.
    trust: (c) => c.command === '\\htmlData',
  })
  if (cache.size > 800) cache.clear()
  cache.set(key, html)
  return html
}

interface Props { children: string; display?: boolean; className?: string; label?: string }
/** Static maths, always left-to-right. */
export const Tex = memo(function Tex({ children, display, className = '', label }: Props) {
  const html = useMemo(() => renderTex(children, display), [children, display])
  return <span className={`math ${className}`} dir="ltr" {...(label ? { role: 'img', 'aria-label': label } : {})} dangerouslySetInnerHTML={{ __html: html }} />
})
