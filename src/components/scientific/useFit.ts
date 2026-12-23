import { useEffect, useLayoutEffect, type RefObject } from 'react'
import { cutX, cutY, markEdges, tall } from '../common/Scroller'

/** The equation and its answer one above the other or side by side, at this size; `snug` drops the air around them and `grow` takes height from the keys. */
interface Way { inline: boolean; size: number; grow: boolean; snug?: boolean }
const stack: Way = { inline: false, size: 1, grow: false }
const row: Way = { inline: true, size: 1, grow: false }
const more = (w: Way, size = 1): Way => ({ ...w, size, grow: true })
const SMALLER = [0.9, 0.82, 0.75].flatMap((s) => [more(stack, s), more(row, s)])
const ROOMY = [stack, { ...stack, snug: true }, more(stack), more(row), ...SMALLER]
/** On a small screen the keys are small already, so they stay put if the width will do. */
const COMPACT = [stack, row, more(row), more(stack), ...SMALLER]
/** Where the keypad already scrolls, a smaller equation beats losing sight of another row of keys. */
const TINY = [stack, row, ...[0.9, 0.82].flatMap((size) => [{ ...row, size }, { ...stack, size }]), more(row), more(stack), ...SMALLER]

/**
 * Picks the first way that shows the whole equation and the whole answer. A line of ordinary height always
 * gets the first one, so the keys do not move while it is typed. When nothing is enough, the maths scrolls.
 */
export function fitMaths(card: HTMLElement): void {
  const box = card.closest<HTMLElement>('.calc-box')
  const body = card.querySelector<HTMLElement>('.screen-body')
  if (!box || !body) return
  const [eq, ans] = [...body.querySelectorAll<HTMLElement>('.scroll-inner')]
  const help = card.querySelector<HTMLElement>('.screen-help')?.offsetHeight ?? 0
  const at = [eq, ans].map((e) => [e.scrollLeft, e.scrollTop])

  // An empty or one-line part still holds its place.
  const floor = (e: HTMLElement) => Math.max(tall(e), parseFloat(getComputedStyle(e.parentElement!).minHeight) || 0)
  const apply = ({ inline, size, grow, snug = false }: Way): boolean => {
    body.toggleAttribute('data-inline', inline)
    body.toggleAttribute('data-snug', snug)
    body.style.setProperty('--fit', String(size))
    const pad = getComputedStyle(body)
    const maths = (inline ? Math.max(floor(eq), floor(ans)) : floor(eq) + floor(ans) + (parseFloat(pad.rowGap) || 0)) + parseFloat(pad.paddingTop) + parseFloat(pad.paddingBottom)
    // With a message below, the card scrolls as a whole instead of squeezing the maths it is about or moving the keys.
    card.style.setProperty('--maths', `${Math.ceil(maths)}px`)
    if (grow) box.style.setProperty('--need', `${Math.ceil(card.scrollHeight - help - body.clientHeight + card.offsetHeight - card.clientHeight + maths)}px`)
    return !cutY(eq) && !cutY(ans) && !(inline && (cutX(eq) || cutX(ans)))
  }
  box.style.removeProperty('--need')
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  const tight = box.clientHeight / rem
  if (!(tight <= 26 ? TINY : tight <= 39 ? COMPACT : ROOMY).some(apply)) apply(more(stack, 0.75))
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
