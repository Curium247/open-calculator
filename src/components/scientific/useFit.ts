import { useEffect, useLayoutEffect, type RefObject } from 'react'
import { cutX, cutY, markEdges, tall } from '../common/Scroller'

/** The equation and its answer one above the other or side by side, at this size; `snug` drops the air around them. */
interface Way { inline: boolean; size: number; snug?: boolean }
const stack: Way = { inline: false, size: 1 }
const row: Way = { inline: true, size: 1 }
const WAYS: Way[] = [stack, { ...stack, snug: true }, row, ...[0.9, 0.82, 0.75].flatMap((size) => [{ ...stack, size, snug: true }, { ...row, size }])]

/**
 * Picks the first way that shows the whole equation and the whole answer in the place the display has. That place
 * never changes with the maths: the keys below must stay under the finger. When nothing is enough, the maths scrolls.
 */
export function fitMaths(card: HTMLElement): void {
  // Where the buttons share a row with the angle switch and their words do not fit, their icons do.
  const buttons = card.querySelector<HTMLElement>('.screen-actions > .scroll-inner')
  if (buttons) {
    buttons.removeAttribute('data-brief')
    buttons.toggleAttribute('data-brief', cutX(buttons))
    markEdges(buttons)
  }
  const body = card.querySelector<HTMLElement>('.screen-body')
  if (!body) return
  const [eq, ans] = [...body.querySelectorAll<HTMLElement>('.scroll-inner')]
  const at = [eq, ans].map((e) => [e.scrollLeft, e.scrollTop])

  // An empty or one-line part still holds its place.
  const floor = (e: HTMLElement) => Math.max(tall(e), parseFloat(getComputedStyle(e.parentElement!).minHeight) || 0)
  const apply = ({ inline, size, snug = false }: Way): boolean => {
    body.toggleAttribute('data-inline', inline)
    body.toggleAttribute('data-snug', snug)
    body.style.setProperty('--fit', String(size))
    // With a message below, the card scrolls as a whole instead of squeezing the maths it is about.
    if (card.querySelector('.screen-help')) {
      const pad = getComputedStyle(body)
      const maths = (inline ? Math.max(floor(eq), floor(ans)) : floor(eq) + floor(ans) + (parseFloat(pad.rowGap) || 0)) + parseFloat(pad.paddingTop) + parseFloat(pad.paddingBottom)
      card.style.setProperty('--maths', `${Math.ceil(maths)}px`)
    }
    return !cutY(eq) && !cutY(ans) && !(inline && (cutX(eq) || cutX(ans)))
  }
  if (!WAYS.some(apply)) apply({ ...stack, size: 0.75, snug: true })
  ;[eq, ans].forEach((e, i) => { [e.scrollLeft, e.scrollTop] = at[i]; markEdges(e) })
}

/** Runs after every change of the display, and when the box or the keypad under it changes size. */
export function useFit(card: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => { if (card.current) fitMaths(card.current) })
  useEffect(() => {
    const el = card.current
    const box = el?.closest('.calc-box')
    if (!el || !box || typeof ResizeObserver === 'undefined') return
    let id = 0
    const again = () => { cancelAnimationFrame(id); id = requestAnimationFrame(() => fitMaths(el)) }
    const watch = new ResizeObserver(again)
    watch.observe(box)
    const pad = box.querySelector('.pad')
    if (pad) watch.observe(pad)
    // The maths fonts arrive after the first paint and change every width.
    document.fonts?.addEventListener('loadingdone', again)
    return () => { cancelAnimationFrame(id); watch.disconnect(); document.fonts?.removeEventListener('loadingdone', again) }
  }, [card])
}
