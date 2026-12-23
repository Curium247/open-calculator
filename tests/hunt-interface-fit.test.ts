// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { markEdges } from '@/components/common/Scroller'
import { fitMaths } from '@/components/scientific/useFit'

/** jsdom has no layout, so the few sizes that matter are worked out here from what the code under test sets. */
const size = (el: Element, of: Record<string, () => number>) => { for (const [k, get] of Object.entries(of)) Object.defineProperty(el, k, { configurable: true, get }) }

/** A display `room` high, whose equation and answer have these natural sizes; taking height from the keys adds up to `extra`. */
function display({ room, extra, eq, ans, width = 300, box = 460 }: { room: number; extra: number; eq: [number, number]; ans: [number, number]; width?: number; box?: number }) {
  document.body.innerHTML = '<div class="calc-box"><section><div class="screen-body"><div><div class="scroll-inner"><b></b></div></div><div><div class="scroll-inner"><b></b></div></div></div></section></div>'
  const get = (s: string) => document.querySelector<HTMLElement>(s)!
  const [calc, card, body] = [get('.calc-box'), get('section'), get('.screen-body')]
  const inline = () => body.hasAttribute('data-inline')
  const k = () => Number(body.style.getPropertyValue('--fit')) || 1
  const high = () => room + Math.min(extra, Math.max(0, parseFloat(calc.style.getPropertyValue('--need') || '0') - room))
  size(calc, { clientHeight: () => box }); size(body, { clientHeight: high }); size(card, { scrollHeight: high, offsetHeight: high, clientHeight: high })
  const parts = [...document.querySelectorAll<HTMLElement>('.scroll-inner')]
  parts.forEach((p, i) => {
    const [w, h] = [eq, ans][i]
    const all = () => (eq[1] + ans[1]) * k()
    const shown = () => (inline() ? Math.min(h * k(), high()) : Math.min(1, high() / all()) * h * k())
    const wide = () => (inline() ? Math.max(0, i ? width - eq[0] * k() : width) : width)
    size(p, { clientHeight: shown, scrollHeight: () => h * k(), clientWidth: wide, scrollWidth: () => Math.max(wide(), w * k()) })
    p.firstElementChild!.getBoundingClientRect = () => ({ top: 0, bottom: h * k(), height: h * k() }) as DOMRect
  })
  fitMaths(card)
  return { inline: inline(), size: k(), need: calc.style.getPropertyValue('--need'), cut: parts.map((p) => p.parentElement!.dataset.cut) }
}

describe('fitting the maths', () => {
  it('leaves an ordinary line and the keys alone', () => {
    expect(display({ room: 68, extra: 24, eq: [120, 28], ans: [60, 26] })).toEqual({ inline: false, size: 1, need: '', cut: ['', ''] })
  })
  it('puts a matrix and its answer side by side on a small phone, without touching the keys', () => {
    expect(display({ room: 68, extra: 24, eq: [70, 65], ans: [90, 60] })).toEqual({ inline: true, size: 1, need: '', cut: ['', ''] })
  })
  it('takes height from the keys where they have some to give, before shrinking large text', () => {
    expect(display({ room: 160, extra: 80, eq: [250, 130], ans: [200, 90], box: 700 })).toEqual({ inline: false, size: 1, need: '220px', cut: ['', ''] })
  })
  it('says so when even the smallest size is cut', () => {
    const r = display({ room: 68, extra: 24, eq: [280, 120], ans: [200, 110] })
    expect(r.size).toBe(0.75)
    expect(r.cut).toEqual(['b', 'b'])
  })
})

describe('scroll arrows', () => {
  const edges = (left: number, top: number, dir = 'ltr') => {
    document.body.innerHTML = `<div><div style="direction:${dir}"><i></i></div></div>`
    const el = document.querySelector<HTMLElement>('div > div')!
    size(el, { clientWidth: () => 100, scrollWidth: () => 200, clientHeight: () => 40, scrollHeight: () => 90, scrollLeft: () => left, scrollTop: () => top })
    el.firstElementChild!.getBoundingClientRect = () => ({ top: -top, bottom: 90 - top, height: 90 }) as DOMRect
    markEdges(el)
    return el.parentElement!.dataset.cut
  }
  it('point to what is hidden, in both directions of reading', () => {
    expect(edges(0, 0)).toBe('b r')
    expect(edges(50, 25)).toBe('t b l r')
    expect(edges(100, 50)).toBe('t l')
    expect(edges(0, 0, 'rtl')).toBe('b l')
    expect(edges(-100, 0, 'rtl')).toBe('b r')
  })
})
