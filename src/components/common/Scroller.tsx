import { useEffect, useLayoutEffect, useRef, type FocusEvent, type HTMLAttributes, type Ref } from 'react'

/** Height of what is inside, padding included. scrollHeight also counts the empty boxes KaTeX hangs below a fraction. */
export function tall(el: Element): number {
  const parts = [...el.children, ...el.querySelectorAll('.base')].map((e) => e.getBoundingClientRect()).filter((r) => r.height)
  if (!parts.length) return el.clientHeight
  const pad = getComputedStyle(el)
  return Math.max(...parts.map((r) => r.bottom)) - Math.min(...parts.map((r) => r.top)) + parseFloat(pad.paddingTop) + parseFloat(pad.paddingBottom)
}
export const cutY = (el: Element): boolean => tall(el) - el.clientHeight > 1
export const cutX = (el: Element): boolean => el.scrollWidth - el.clientWidth > 2

/** Names the sides with more behind them on the frame, where the stylesheet fades that edge and shows its arrow. */
export function markEdges(el: HTMLElement): void {
  const { scrollTop, clientHeight, scrollHeight, clientWidth, scrollWidth } = el
  // Counted from the left in either language; in Hebrew scrollLeft runs from 0 down.
  const left = getComputedStyle(el).direction === 'rtl' ? scrollWidth - clientWidth + el.scrollLeft : el.scrollLeft
  const sides = [cutY(el) && scrollTop > 2 && 't', cutY(el) && Math.min(scrollHeight, tall(el)) - clientHeight - scrollTop > 2 && 'b', cutX(el) && left > 2 && 'l', cutX(el) && scrollWidth - clientWidth - left > 2 && 'r']
  if (el.parentElement) el.parentElement.dataset.cut = sides.filter(Boolean).join(' ')
}

interface Props extends HTMLAttributes<HTMLDivElement> { frame?: string; ref?: Ref<HTMLDivElement> }

/** Less than what shows between two arrows, so that nothing is jumped over. */
const step = (seen: number) => Math.max(24, seen - 64)
const ARROWS = [['t', '↑', 0, -1], ['b', '↓', 0, 1], ['l', '←', -1, 0], ['r', '→', 1, 0]] as const

/** The browser may leave a tabbed-to button half out of the box, or in Hebrew outside it. A click must not move what it is on. */
function reveal(e: FocusEvent<HTMLElement>): void {
  if (e.target !== e.currentTarget && e.target.matches(':focus-visible')) e.target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
}

/**
 * A box that scrolls, and says so for as long as something is out of sight. The arrows are for pointers that cannot
 * swipe; the keyboard and screen readers reach what is inside without them.
 */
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
      <div {...rest} className={`scroll-inner ${className}`} onScroll={(e) => markEdges(e.currentTarget)} onFocus={reveal} ref={(node) => { el.current = node; if (typeof ref === 'function') ref(node); else if (ref) ref.current = node }}>{children}</div>
      {ARROWS.map(([side, face, x, y]) => (
        <button
          key={side} type="button" tabIndex={-1} aria-hidden className="scroll-arrow" data-side={side}
          onMouseDown={(e) => e.preventDefault()} onClick={() => el.current?.scrollBy(x * step(el.current.clientWidth), y * step(el.current.clientHeight))}
        ><i>{face}</i></button>
      ))}
    </div>
  )
}
