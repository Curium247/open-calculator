import { useEffect, useLayoutEffect, useRef, type HTMLAttributes, type Ref } from 'react'

/** Height of what is inside, padding included. scrollHeight also counts the empty boxes KaTeX hangs below a fraction. */
export function tall(el: Element): number {
  const parts = [...el.children, ...el.querySelectorAll('.base')].map((e) => e.getBoundingClientRect()).filter((r) => r.height)
  if (!parts.length) return el.clientHeight
  const pad = getComputedStyle(el)
  return Math.max(...parts.map((r) => r.bottom)) - Math.min(...parts.map((r) => r.top)) + parseFloat(pad.paddingTop) + parseFloat(pad.paddingBottom)
}
export const cutY = (el: Element): boolean => tall(el) - el.clientHeight > 1
export const cutX = (el: Element): boolean => el.scrollWidth - el.clientWidth > 2

/** Names the sides with more behind them on the frame, where the stylesheet fades that edge and puts an arrow on it. */
export function markEdges(el: HTMLElement): void {
  const { scrollTop, clientHeight, scrollHeight, clientWidth, scrollWidth } = el
  // Counted from the left in either language; in Hebrew scrollLeft runs from 0 down.
  const left = getComputedStyle(el).direction === 'rtl' ? scrollWidth - clientWidth + el.scrollLeft : el.scrollLeft
  const sides = [cutY(el) && scrollTop > 2 && 't', cutY(el) && Math.min(scrollHeight, tall(el)) - clientHeight - scrollTop > 2 && 'b', cutX(el) && left > 2 && 'l', cutX(el) && scrollWidth - clientWidth - left > 2 && 'r']
  if (el.parentElement) el.parentElement.dataset.cut = sides.filter(Boolean).join(' ')
}

interface Props extends HTMLAttributes<HTMLDivElement> { frame?: string; ref?: Ref<HTMLDivElement> }

/** A box that scrolls, and says so for as long as something is out of sight. */
export function Scroller({ frame = '', className = '', ref, children, ...rest }: Props) {
  const el = useRef<HTMLDivElement | null>(null)
  useLayoutEffect(() => { if (el.current) markEdges(el.current) })
  useEffect(() => {
    if (!el.current || typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(([e]) => markEdges(e.target as HTMLElement))
    watch.observe(el.current)
    return () => watch.disconnect()
  }, [])
  return (
    <div className={`scroll-frame ${frame}`}>
      <div {...rest} className={`scroll-inner ${className}`} onScroll={(e) => markEdges(e.currentTarget)} ref={(node) => { el.current = node; if (typeof ref === 'function') ref(node); else if (ref) ref.current = node }}>{children}</div>
    </div>
  )
}
