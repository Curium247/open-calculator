// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FormulaDrawer } from '@/components/formulas/FormulaDrawer'
import { ToolsDrawer } from '@/components/tools/ToolsDrawer'
import { evaluateLine } from '@/engine/calc'
import { emptyEnv, isMatrix } from '@/engine/evaluate'
import { useCalc } from '@/store/calculator'
import { useFormulas } from '@/store/formulas'
import { useSettings } from '@/store/settings'
import { useUi, type ToolTab } from '@/store/ui'
import { useVars } from '@/store/variables'

// Whole drawers are slow to query in jsdom when the machine is busy.
vi.setConfig({ testTimeout: 20000 })

beforeEach(() => act(() => {
  useSettings.getState().set({ lang: 'en', mode: 'standard', angle: 'DEG', complex: false, exact: true, digits: 10 })
  useFormulas.setState({ custom: [] }); useVars.setState({ defs: [], playing: [] })
  useUi.setState({ panel: null, formulaQuery: '' })
}))
/** Labels carry invisible direction marks around their numbers. */
const boxes = (label: string | RegExp) => screen.getAllByLabelText((l) => { const s = l.replace(/[\u2066\u2069]/g, '').trim(); return typeof label === 'string' ? s === label : label.test(s) })
const type = (label: string | RegExp, value: string, at = 0) => fireEvent.change(boxes(label)[at], { target: { value } })
const button = (name: string | RegExp) => screen.getAllByRole('button', { name })[0]
const flat = (el: Element | null) => (el?.textContent ?? '').replace(/[\s\u200b\u2066\u2069]/g, '').replace(/−/g, '-')
const openTool = (tab: ToolTab) => { act(() => useUi.getState().openTool(tab)); return render(<ToolsDrawer />) }
const openFormulas = (query: string) => { act(() => useUi.getState().openFormula(query)); return render(<FormulaDrawer />) }

describe('formula drawer', () => {
  it('explains a value the quantity cannot have, in both languages', () => {
    openFormulas('Pythagorean theorem')
    fireEvent.click(button('Solve'))
    const [b, c] = screen.getAllByRole('textbox')
    fireEvent.change(b, { target: { value: '-3' } }); fireEvent.change(c, { target: { value: '5' } })
    expect(flat(screen.getByRole('alert'))).toBe('CheckthevalueofbItmustbegreaterthan0.')
    act(() => useSettings.getState().set({ lang: 'he' }))
    expect(flat(screen.getByRole('alert'))).toContain('גדולמ־0')
    fireEvent.change(b, { target: { value: '3' } })
    expect(screen.queryByRole('alert')).toBeNull()
  })
  it('shows a formula picked in the palette even when an old filter would hide it', () => {
    openFormulas('Law of Sines')
    fireEvent.click(button('3 Units'))
    fireEvent.change(screen.getByLabelText('All topics'), { target: { value: 'geometry' } })
    act(() => useUi.getState().openFormula('Law of Cosines'))
    expect(screen.getByRole('heading', { name: 'Law of Cosines' })).toBeTruthy()
  })
  it('keeps the filter while typing in the search box itself', () => {
    openFormulas('Law of Sines')
    fireEvent.click(button('3 Units'))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'law' } })
    expect(button('3 Units').getAttribute('aria-pressed')).toBe('true')
  })
  it('gets out of the way on a phone after Insert and Graph', () => {
    for (const name of ['Insert', 'Graph']) {
      const r = openFormulas('Equation of a circle')
      fireEvent.click(button(name))
      expect(useUi.getState().panel, name).toBeNull()
      r.unmount()
    }
    const real = window.matchMedia
    window.matchMedia = ((q: string) => ({ ...real(q), matches: true })) as typeof window.matchMedia
    openFormulas('Equation of a circle')
    fireEvent.click(button('Insert'))
    expect(useUi.getState().panel).toBe('formulas')
    window.matchMedia = real
  })
})

describe('own formulas', () => {
  const fill = (title: string, eq: string) => { type('Name', title); type(/^Formula/, eq); fireEvent.click(button('Save')) }
  it('accepts pasted superscripts and minus signs', () => {
    openFormulas('Law of Sines'); fireEvent.click(button(/Add your own/)); fill('mine', 'c² = a² – b²')
    expect(useFormulas.getState().custom.map((c) => c.equation)).toEqual(['c^2 = a^2 - b^2'])
  })
  it('refuses a constant as the subject and says why', () => {
    openFormulas('Law of Sines'); fireEvent.click(button(/Add your own/)); fill('energy', 'e = m*c^2')
    expect(useFormulas.getState().custom).toEqual([])
    expect(screen.getByText(/is a .*constant/)).toBeTruthy()
    type(/^Formula/, 'E = m*c^2'); fireEvent.click(button('Save'))
    expect(useFormulas.getState().custom).toHaveLength(1)
  })
  it.each(['π = C/d', 'pi = C/(2r)', 'φ = a/b'])('accepts %s, which is about the constant itself', (eq) => {
    openFormulas('Law of Sines'); fireEvent.click(button(/Add your own/)); fill('mine', eq)
    expect(useFormulas.getState().custom).toHaveLength(1)
  })
  it('survives an edit that removes the unknown being solved for', () => {
    act(() => useFormulas.getState().save({ title: 'קינטית', note: '', equation: 'E = m*v', levels: [], tags: [] }))
    openFormulas('קינטית')
    fireEvent.click(button('Solve'))
    fireEvent.change(screen.getByLabelText('Find'), { target: { value: 'v' } })
    screen.getAllByRole('textbox').forEach((b) => fireEvent.change(b, { target: { value: '6' } }))
    const { id } = useFormulas.getState().custom[0]
    act(() => useFormulas.getState().save({ id, title: 'קינטית', note: '', equation: 'E = m', levels: [], tags: [] }))
    expect((screen.getByLabelText('Find') as HTMLSelectElement).value).toBe('E')
    act(() => useFormulas.getState().save({ id, title: 'קינטית', note: '', equation: '3 + 4', levels: [], tags: [] }))
    expect(screen.queryByLabelText('Find')).toBeNull()
  })
})

describe('equation solver', () => {
  it('keeps what was typed for each size', () => {
    openTool('solver')
    type('Equation 1', 'x + y = 10')
    fireEvent.click(screen.getByRole('radio', { name: '3 unknowns' }))
    type('Equation 3', 'z = 4')
    fireEvent.click(screen.getByRole('radio', { name: '2 unknowns' }))
    expect((boxes('Equation 1')[0] as HTMLInputElement).value).toBe('x + y = 10')
    fireEvent.click(screen.getByRole('radio', { name: '3 unknowns' }))
    expect((boxes('Equation 3')[0] as HTMLInputElement).value).toBe('z = 4')
  })
  it('reads equations pasted with typographic signs', () => {
    openTool('solver')
    type('Equation 1', '2·x – y = 3'); type('Equation 2', 'y = 5')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(flat(document.querySelector('.text-accent.sheet'))).toContain('x=4')
  })
  const quad = (a: string, b: string, c: string) => { type('a', a); type('b', b); type('c', c); return document.querySelectorAll('.text-accent.sheet') }
  it('keeps 1/3 exact, so a double root stays one root', () => {
    openTool('solver')
    expect(flat([...quad('1/3', '2', '3')].at(-1)!)).toBe('x=-3')
  })
  it('does not go on showing the old answer when a is 0', () => {
    openTool('solver')
    expect(flat([...quad('0', '2', '5')].at(-1)!)).toMatch(/^x=-/)
    expect(flat([...quad('0', '2', '5')].at(-1)!)).not.toContain('x1')
  })
  it('reads small coefficients as numbers', () => {
    openTool('solver')
    // x² + 1e-7x = 0, not x² + (e − 7)x = 0
    const out = flat([...quad('1', '1e-7', '0')].at(-1)!)
    expect(out).toContain('x2=0'); expect(out).not.toContain('4.28')
  })
  it.each([['-1e-7', 3.162277660e-4], ['−1e−7', 3.162277660e-4], ['(-1e-7)', 3.162277660e-4], ['-(1e-7)', 3.162277660e-4], ['-1E-7', 3.162277660e-4], ['-4e-2', 0.2], ['-.4e-1', 0.2], ['-1e+2', 10], ['-9e2', 30], ['-1/1e-2', 10]])('x² + c = 0 for c = %s', (c, root) => {
    act(() => useSettings.getState().set({ exact: false }))
    openTool('solver')
    const roots = flat([...quad('1', '0', c)].at(-1)!).split(',').map((s) => Number(s.replace(/^x\d=/, '').replace(/×10(-?\d+)/, 'e$1')))
    expect(roots).toHaveLength(2)
    expect(roots[1]).toBeCloseTo(root, 9)
    expect(roots[0]).toBeCloseTo(-root, 9)
  })
  it.each(['1e-7', '(1e-7)', '+1e-7', '1E-7', '4e2'])('x² + c = 0 has no real root for c = %s', (c) => {
    openTool('solver')
    expect(flat([...quad('1', '0', c)].at(-1)!)).not.toMatch(/\d/)
  })
  it('a coefficient with an unknown name in it is not computed', () => {
    openTool('solver')
    const n = document.querySelectorAll('.text-accent.sheet').length
    for (const c of ['0x10', 'k', '1/0', '1e-', 'Infinity']) { expect(quad('1', '0', c), c).toHaveLength(n - 1); expect(boxes('c')[0].getAttribute('aria-invalid'), c).toBe('true') }
  })
  it('shows no answer while a field is unfinished', () => { openTool('solver'); const n = document.querySelectorAll('.text-accent.sheet').length; expect(quad('1', '-', '6')).toHaveLength(n - 1) })
})

describe('matrices', () => {
  it('a stored variable called B in a cell is not swapped for the matrix B', () => {
    act(() => useVars.getState().setVar('B', '7'))
    openTool('matrix')
    fireEvent.click(screen.getByRole('radio', { name: 'det(A)' }))
    type('Matrix A, row 1, column 1', 'B'); type('Matrix A, row 1, column 2', '0'); type('Matrix A, row 2, column 1', '0'); type('Matrix A, row 2, column 2', '2')
    fireEvent.click(button(/Insert into/))
    expect(useCalc.getState().input).toBe('det([B, 0; 0, 2])')
  })
  it('determinants, products and inverses agree with working by hand', () => {
    let seed = 5
    const r = () => { seed = (seed * 16807) % 2147483647; return (seed % 41) - 20 }
    const text = (m: number[][]) => `[${m.map((x) => x.join(', ')).join('; ')}]`
    const rows = (s: string) => { const o = evaluateLine(s, emptyEnv()).outcome; return o.kind === 'value' && isMatrix(o.value) ? o.value.rows : o.kind === 'value' ? [[o.value as number]] : null }
    for (let k = 0; k < 200; k++) {
      const [A, B] = [0, 1].map(() => Array.from({ length: 3 }, () => [r(), r(), r()]))
      const [[a, b, c], [d, e, f], [g, h, i]] = A
      const D = a * e * i + b * f * g + c * d * h - c * e * g - b * d * i - a * f * h
      expect(rows(`det(${text(A)})`)![0][0]).toBeCloseTo(D, 8)
      expect(rows(`${text(A)}*${text(B)}`)).toEqual(A.map((x) => [0, 1, 2].map((j) => x.reduce((s, v, n) => s + v * B[n][j], 0))))
      const inv = rows(`inv(${text(A)})`)
      if (D === 0) expect(inv).toBeNull()
      else inv!.forEach((x, p) => x.forEach((v, q) => expect(v * D).toBeCloseTo([[e * i - f * h, c * h - b * i, b * f - c * e], [f * g - d * i, a * i - c * g, c * d - a * f], [d * h - e * g, b * g - a * h, a * e - b * d]][p][q], 6)))
    }
  })
})

describe('complex numbers', () => {
  const field = (label: string | RegExp, at = 0) => (boxes(label)[at] as HTMLInputElement).value
  const set = (label: string | RegExp, value: string, at = 0) => { type(label, value, at); fireEvent.blur(boxes(label)[at]) }
  it('explains a division by zero instead of going blank', () => {
    openTool('complex')
    set('Real part a', '0', 1); set('Imaginary part b', '0', 1)
    fireEvent.click(document.querySelectorAll<HTMLElement>('button[aria-pressed]')[3])
    expect(screen.getByText('Division by zero')).toBeTruthy()
  })
  it('the drawing reads left to right in Hebrew, so labels do not cover the axes', () => {
    openTool('complex')
    expect(document.querySelector('svg.touch-none')!.getAttribute('direction')).toBe('ltr')
  })
  it('a quarter turn has no stray real part', () => {
    openTool('complex')
    set(/^Argument/, '90')
    expect([field('Real part a'), field('Imaginary part b')]).toEqual(['0', '5'])
    act(() => useSettings.getState().set({ angle: 'RAD' }))
    set(/^Argument/, 'pi')
    expect([field('Real part a'), field('Imaginary part b')]).toEqual(['-5', '0'])
    expect(flat(screen.getByText('Rectangular').nextElementSibling)).toBe('-5')
  })
  it('typing a modulus of 0.5 digit by digit keeps the argument', () => {
    openTool('complex')
    set(/^Argument/, '30')
    for (const s of ['0', '0.', '0.5']) type('Modulus r', s)
    expect(Number(field(/^Argument/))).toBeCloseTo(30, 8)
    expect(Number(field('Imaginary part b'))).toBeCloseTo(0.25, 8)
  })
  it.each([['3', '4', 53.13010235], ['-3', '4', 126.8698976], ['-3', '-4', -126.8698976], ['3', '-4', -53.13010235], ['-3', '0', 180], ['0', '-2', -90]])('argument of %s + %si', (re, im, want) => {
    openTool('complex')
    set('Real part a', re); set('Imaginary part b', im)
    expect(Number(field(/^Argument/))).toBeCloseTo(want, 6)
  })
  it('leaves no rounding dust in a product of polar numbers', () => {
    openTool('complex')
    const cis = (r: number, d: number) => [r * Math.cos((d * Math.PI) / 180), r * Math.sin((d * Math.PI) / 180)].map(String)
    const [z, w] = [cis(2, 80), cis(3, 100)]
    set('Real part a', z[0]); set('Imaginary part b', z[1]); set('Real part a', w[0], 1); set('Imaginary part b', w[1], 1)
    expect(flat(document.querySelector('.text-accent.sheet'))).toBe('=-6')
  })
  it('the point follows the pointer to the edge without running away', () => {
    openTool('complex')
    const svg = document.querySelector<SVGSVGElement>('svg.touch-none')!
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 200 }) as DOMRect
    const at = (x: number) => ({ pointerId: 1, buttons: 1, clientX: x, clientY: 100 })
    fireEvent.pointerDown(svg, at(190))
    const first = Number(field('Real part a'))
    for (let i = 0; i < 30; i++) fireEvent.pointerMove(svg, at(190))
    expect(Number(field('Real part a'))).toBe(first)
    fireEvent.pointerUp(svg, at(190)); fireEvent.pointerMove(svg, at(10))
    expect(Number(field('Real part a'))).toBe(first)
  })
})
