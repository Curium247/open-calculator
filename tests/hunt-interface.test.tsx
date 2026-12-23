// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '@/App'
import { he } from '@/i18n/he'
import { useCalc, type Entry } from '@/store/calculator'
import { useGraph } from '@/store/graph'
import { useSettings } from '@/store/settings'
import { useUi } from '@/store/ui'
import { useVars } from '@/store/variables'
import { contrast, legibleAccent, THEMES } from '@/themes'

const input = () => useCalc.getState().input
const set = (s: string) => act(() => useCalc.getState().setInput(s))
const press = (name: string | RegExp) => fireEvent.click(screen.getAllByRole('button', { name })[0])
const entry = (src: string, i: number): Entry => ({ id: `e${i}`, src, at: i, pinned: false, ansRef: null })
/** Answers media queries for a window of this size with this kind of pointer. */
const screenOf = (w: number, h: number, pointer: 'fine' | 'coarse' = 'coarse') => {
  const one = (q: string) => [...q.matchAll(/\(([a-z-]+): ([^)]+)\)/g)].every(([, k, v]) => {
    const n = v.includes('/') ? Number(v.split('/')[0]) / Number(v.split('/')[1]) : parseFloat(v)
    return ({ 'min-width': w >= n, 'max-width': w <= n, 'min-height': h >= n, 'max-height': h <= n, 'min-aspect-ratio': w / h >= n, pointer: v === pointer } as Record<string, boolean>)[k] ?? false
  })
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: media.split(',').some(one), media, addEventListener() {}, removeEventListener() {} }))
}

beforeEach(() => {
  vi.unstubAllGlobals()
  act(() => {
    useCalc.getState().replaceAll({ input: '', entries: [], memory: null }); useVars.getState().replaceAll([]); useGraph.getState().clear()
    useSettings.getState().set({ lang: 'en', mode: 'standard', angle: 'DEG', onboarded: true, theme: 'light', uiScale: 1, keypad: 'full', hand: 'right' }); useUi.setState({ panel: null, palette: false, shortcuts: false })
  })
})

describe('layout by screen', () => {
  it('keeps the equation beside the keys, the history and the variables on a phone held sideways', () => {
    screenOf(780, 360)
    render(<App />)
    for (const tab of ['Standard', /^History/, 'Variables']) {
      fireEvent.click(within(screen.getByRole('main')).getByRole('radio', { name: tab }))
      expect(screen.getByLabelText('Expression', { selector: 'input' })).toBeTruthy()
    }
    fireEvent.click(within(screen.getByRole('main')).getByRole('radio', { name: 'Standard' }))
    for (const k of ['sin', 'x', '7', 'Evaluate', 'Previous answer']) expect(screen.getByRole('button', { name: k })).toBeTruthy()
  })
  it('counts the interface scale when it decides what fits', () => {
    screenOf(1100, 800, 'fine')
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Variables' })).toBeTruthy()
    // Three columns need about 1300px at this size and used to run off the window.
    act(() => useSettings.getState().set({ uiScale: 1.3 }))
    expect(screen.queryByRole('heading', { name: 'Variables' })).toBeNull()
  })
  it('has letter keys on a tablet, where there is no other way to type them', () => {
    screenOf(800, 1280)
    render(<App />)
    fireEvent.click(screen.getByRole('radio', { name: 'abc' }))
    press('k')
    expect(input()).toBe('k')
  })
  it('undoes the calculator, not a hidden graph, when Split view does not fit', () => {
    screenOf(800, 1280)
    act(() => { useSettings.getState().set({ mode: 'split' }); useGraph.getState().add('y = x') })
    render(<App />)
    set('12'); set('123')
    fireEvent.keyDown(window, { key: 'z', code: 'KeyZ', ctrlKey: true })
    expect(input()).toBe('12')
    expect(useGraph.getState().items).toHaveLength(1)
  })
})

describe('keypad', () => {
  it.each([[8.1e-8, '3*', '3*0.000000081'], [5, '2', '2(5)'], [-4, '', '(-4)'], [1e21, '', '1000000000000000000000']])('recalls %s from memory as that number', (m, before, after) => {
    render(<App />)
    act(() => useCalc.getState().setMemory(m)); set(before)
    press('Recall memory')
    expect(input()).toBe(after)
    const kept = after === '2(5)' ? 10 : before ? 3 * m : m
    act(() => { useCalc.getState().commit() })
    act(() => useCalc.getState().setInput('Ans')); act(() => { useCalc.getState().commit() })
    expect(screen.getAllByRole('img').length).toBeGreaterThan(0)
    press('Clear memory'); set('Ans'); press('Add to memory')
    expect(useCalc.getState().memory! / kept).toBeCloseTo(1, 9)
  })
  it.each([
    ['3', 0, 5, '(5)3', 15], ['a', 1, 5, 'a(5)', 10], ['a', 0, 5, '(5)a', 10], ['Ans', 3, 5, 'Ans(5)', 35], ['π', 1, 2, 'π(2)', 2 * Math.PI], ['(1+1)', 5, 5, '(1+1)(5)', 10],
    ['12', 1, 5, '1(5)2', 10], ['3!', 2, 5, '3!(5)', 30], ['4+', 2, 5, '4+5', 9], ['2^', 2, 5, '2^5', 32], ['2E', 2, 5, '2E5', 200000], ['2E', 2, -5, '2E-5', 0.00002], ['2E3', 2, 5, '2E53', 2e53], ['log_', 4, 2, 'log_2', null], ['3', 0, 8.1e-8, '(0.000000081)3', 2.43e-7],
  ])('recalls memory into %s at %i as a factor, never as part of a number or name', (src, caret, m, out, value) => {
    act(() => { useVars.getState().setVar('a', '2'); useCalc.getState().replaceAll({ input: '', memory: m, entries: [entry('7', 0)] }) })
    render(<App />)
    act(() => useCalc.getState().setInput(src, caret))
    press('Recall memory')
    expect(input()).toBe(out)
    if (value === null) return
    act(() => useCalc.getState().setMemory(null))
    press('Add to memory')
    expect(useCalc.getState().memory! / value).toBeCloseTo(1, 9)
  })
  it('replaces a selection between two digits with a factor', () => {
    render(<App />)
    act(() => { useCalc.getState().setMemory(5); useCalc.getState().setInput('2+3', [1, 2]) })
    press('Recall memory')
    expect(input()).toBe('2(5)3')
  })
  it('shows the caret it moves', () => {
    screenOf(390, 844)
    render(<App />)
    set('123')
    press('Move left')
    const field = screen.getByLabelText<HTMLInputElement>('Expression', { selector: 'input' })
    expect(document.activeElement).toBe(field)
    expect(field.selectionStart).toBe(2)
    press('9')
    expect(input()).toBe('1293')
  })
})

describe('focus and caret', () => {
  it('goes on at the end of the line kept from last time', async () => {
    localStorage.setItem('oc-calculator', JSON.stringify({ state: { input: '12+34', entries: [], memory: null }, version: 1 }))
    vi.resetModules()
    const { useCalc: fresh } = await import('@/store/calculator')
    await import('@/components/scientific/Display')
    expect(fresh.getState().input).toBe('12+34')
    fresh.getState().insert('7')
    expect(fresh.getState().input).toBe('12+347')
    expect(fresh.getState().past).toEqual(['12+34'])
  })
  it.each(['palette', 'shortcuts'] as const)('gives the focus back when the %s dialog closes', (which) => {
    render(<App />)
    const from = screen.getByRole('button', { name: 'Formulas' })
    from.focus()
    act(() => useUi.getState().set({ [which]: true }))
    const inside = document.querySelector<HTMLElement>('dialog input, dialog button')!
    act(() => inside.focus())
    act(() => useUi.getState().set({ [which]: false }))
    expect(document.querySelector('dialog')).toBeNull()
    expect(document.activeElement).toBe(from)
  })
})

describe('history', () => {
  it('keeps the search box while it is filtering, however short the list gets', () => {
    act(() => useCalc.getState().replaceAll({ input: '', memory: null, entries: ['1+1', '2+2', '3+3', '4+4', '7+7'].map(entry) }))
    render(<App />)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '7+7' } })
    act(() => useCalc.getState().removeEntry('e4'))
    // Four lines are left and none match: without the box there would be no way to see them again.
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } })
    expect(document.querySelectorAll('ol li').length).toBeGreaterThanOrEqual(4)
  })
})

describe('variables', () => {
  it('stops a playing slider when its value is typed over', () => {
    act(() => { useVars.getState().setVar('a', '1', { min: 0, max: 10, step: 1 }); useVars.getState().togglePlay('a') })
    render(<App />)
    fireEvent.change(screen.getByLabelText(/Value for/), { target: { value: '2b' } })
    expect(useVars.getState().playing).toEqual([])
    expect(useVars.getState().defs[0].expr).toBe('2b')
  })
  describe('slider limits past the value', () => {
    const def = () => useVars.getState().defs[0]
    const open = (v: string) => {
      act(() => useVars.getState().setVar('a', v, { min: -10, max: 20, step: 0.1 }))
      render(<App />)
      fireEvent.click(screen.getByRole('button', { name: 'Min' }))
      return { min: screen.getByLabelText('Min', { selector: 'input' }), max: screen.getByLabelText('Max', { selector: 'input' }), track: screen.getByRole<HTMLInputElement>('slider', { name: 'a' }) }
    }
    it('moves the value to a lower limit set above it', () => {
      const { min, track } = open('2')
      fireEvent.change(min, { target: { value: '3' } }); fireEvent.blur(min)
      expect(def()).toMatchObject({ expr: '3', slider: { min: 3, max: 20 } })
      expect(track.value).toBe('3')
    })
    it('moves the value to an upper limit set below it, on Enter too', () => {
      const { max } = open('12')
      fireEvent.change(max, { target: { value: '5' } }); fireEvent.keyDown(max, { key: 'Enter' })
      expect(def()).toMatchObject({ expr: '5', slider: { min: -10, max: 5 } })
    })
    it('leaves the value alone while a limit is half typed', () => {
      const { max } = open('12')
      for (const value of ['1', '15']) {
        fireEvent.change(max, { target: { value } })
        expect(def().expr).toBe('12')
        expect(def().slider!.max).toBeGreaterThanOrEqual(12)
      }
      fireEvent.blur(max)
      expect(def()).toMatchObject({ expr: '12', slider: { min: -10, max: 15 } })
    })
    it('shows an old slider whose value lies outside it where the value is', () => {
      act(() => useVars.getState().replaceAll([{ name: 'a', expr: '2', slider: { min: 3, max: 10, step: 0.1 } }]))
      render(<App />)
      expect(screen.getByRole<HTMLInputElement>('slider', { name: 'a' }).value).toBe('2')
    })
  })
  it('does not offer to redefine Ans', () => {
    act(() => useCalc.getState().replaceAll({ input: 'Ans + 1', memory: null, entries: [entry('4', 0)] }))
    const { container } = render(<App />)
    fireEvent.click(container.querySelector('#main .editable [data-k="var"]')!)
    expect(within(screen.getByRole('dialog')).queryByRole('textbox')).toBeNull()
  })
})

describe('function editor', () => {
  it.each([['arsinh(2)', 'arcosh'], ['artanh(0.5)', 'arsinh'], ['arccot(2)', 'arcsin'], ['det([1,2;3,4])', 'inv']])('offers functions of the same kind for %s, with the current one marked', (src, sibling) => {
    const { container } = render(<App />)
    set(src)
    fireEvent.click(container.querySelector('#main .editable [data-k="fn"]')!)
    const card = within(screen.getByRole('dialog'))
    expect(card.getAllByRole('button', { pressed: true }).map((b) => b.textContent)).toEqual([src.slice(0, src.indexOf('('))])
    expect(card.getByRole('button', { name: sibling })).toBeTruthy()
  })
})

describe('a row that scrolls', () => {
  const row = () => document.querySelector<HTMLElement>('.screen-actions > .scroll-inner')!
  it('has arrows that scroll it when pressed, and leaves them out for the keyboard and screen readers', () => {
    render(<App />)
    set('x^2/2-3x+1=0')
    const by = vi.fn()
    row().scrollBy = by
    Object.defineProperty(row(), 'clientWidth', { value: 186 })
    const arrow = (side: string) => row().parentElement!.querySelector<HTMLButtonElement>(`button[data-side="${side}"]`)!
    fireEvent.click(arrow('r')); fireEvent.click(arrow('l'))
    expect(by.mock.calls.map(([x]) => Math.sign(x))).toEqual([1, -1])
    expect(Math.abs(by.mock.calls[0][0])).toBeLessThan(186 - 48)
    expect([arrow('r').tabIndex, arrow('r').getAttribute('aria-hidden')]).toEqual([-1, 'true'])
  })
  it('brings a button reached by keyboard into view', () => {
    render(<App />)
    set('x^2/2-3x+1=0')
    const seen: Element[] = []
    const real = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function () { seen.push(this) }
    const tex = within(row()).getByRole('button', { name: 'Copy as LaTeX' })
    act(() => tex.focus())
    Element.prototype.scrollIntoView = real
    expect(seen).toEqual([tex])
  })
  it('shows icons with a name and a tooltip where the words do not fit', () => {
    render(<App />)
    set('x^2+x+1=0')
    expect(row().hasAttribute('data-brief')).toBe(false)
    Object.defineProperties(row(), { clientWidth: { value: 186, configurable: true }, scrollWidth: { get: () => (row().hasAttribute('data-brief') ? 180 : 435), configurable: true } })
    set('x^2+x+2=0')
    expect(row().hasAttribute('data-brief')).toBe(true)
    for (const b of within(row()).getAllByRole('button')) expect([b.getAttribute('aria-label'), b.title].every(Boolean), b.textContent!).toBe(true)
  })
})

describe('Hebrew', () => {
  it('marks maths inside sentences so that it is not shown backwards', () => {
    const texts: string[] = []
    const walk = (o: object): void => { for (const v of Object.values(o)) if (typeof v === 'string') texts.push(v); else walk(v as object) }
    walk(he)
    for (const s of texts.filter((x) => /[א-ת]/.test(x))) {
      const loose = s.replace(/\u2066[^\u2069]*\u2069/g, '')
      // A sign in front of a number, "= …", or a factorial, degree or σ after a placeholder all jump to the wrong side.
      expect(loose, s).not.toMatch(/[−√]\d|= …|\} = \d|\}[!°σ]|×\{|[א-ת] \( /)
    }
  })
})

describe('accent', () => {
  it('stays readable on the theme and on its own tint for any picked colour', () => {
    const tint = (a: string, b: string) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * 0.84 + parseInt(b.slice(i, i + 2), 16) * 0.16).toString(16).padStart(2, '0')).join('')}`
    for (const th of THEMES) for (const c of ['#cc00ff', '#663366', '#0000ff', '#ff0099', '#669999', '#0066cc', '#ffffff', '#000000', '#1d3fbb']) {
      const a = legibleAccent(c, th.swatch[1], th.dark)
      expect(contrast(a, th.swatch[1]), `${th.id} ${c}`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(a, tint(th.swatch[1], a)), `${th.id} ${c} tint`).toBeGreaterThanOrEqual(4.45)
    }
  })
})
