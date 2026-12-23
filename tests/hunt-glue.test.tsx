// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { MatrixTool } from '@/components/tools/MatrixTool'
import { ErrorHelper } from '@/components/error-helper/ErrorHelper'
import { solveFor } from '@/components/formulas/solve'
import { SolverForm } from '@/components/formulas/SolverForm'
import { Keypad } from '@/components/scientific/Keypad'
import { answer, Outcome, present } from '@/components/scientific/Outcome'
import { FORMULAS } from '@/data/bagrutFormulas'
import { evaluateLine } from '@/engine/calc'
import { emptyEnv } from '@/engine/evaluate'
import type { AngleMode } from '@/engine/exact'
import { en } from '@/i18n/en'
import { he } from '@/i18n/he'
import { exportHistory } from '@/lib/exportHistory'
import { openSharedGraph } from '@/lib/actions'
import { useCalc } from '@/store/calculator'
import { useGraph } from '@/store/graph'
import { useSettings } from '@/store/settings'
import { encodeGraph } from '@/store/share'
import { useVars } from '@/store/variables'

const graph = () => useGraph.getState()
const vars = () => Object.fromEntries(useVars.getState().defs.map((d) => [d.name, d.expr]))

beforeEach(() => {
  useCalc.getState().replaceAll({ input: '', entries: [], memory: null })
  useVars.getState().replaceAll([])
  graph().replaceAll({ items: [], view: { cx: 0, cy: 0, ux: 1 / 40, uy: 1 / 40 } })
  useSettings.getState().set({ lang: 'en', mode: 'standard', angle: 'DEG', onboarded: true })
})

/** A link to y = a·x + b with a = 3 and b = 4, then a student's own graph with a = 7 and m = 1. */
function link(): string {
  useVars.getState().setVar('a', '3'); useVars.getState().setVar('b', '4'); graph().add('y = a*x + b')
  const hash = encodeGraph()
  useVars.getState().replaceAll([]); graph().replaceAll({ items: [], view: graph().view })
  useVars.getState().setVar('a', '7', { min: -9, max: 9, step: 1 }); useVars.getState().setVar('m', '1'); graph().add('y = a*x^2')
  return hash
}

describe('undo after opening a shared graph', () => {
  it.each(['at once', 'later'])('brings back the variables it changed, %s, and redo opens it again', async (when) => {
    const hash = link()
    expect(openSharedGraph(hash)).toBe(true)
    if (when === 'later') await Promise.resolve()
    expect(vars()).toEqual({ a: '3', b: '4', m: '1' })
    graph().undo()
    expect(vars()).toEqual({ a: '7', m: '1' })
    expect(useVars.getState().defs.find((d) => d.name === 'a')!.slider).toEqual({ min: -9, max: 9, step: 1 })
    expect(graph().items.map((i) => i.src)).toEqual(['y = a*x^2'])
    graph().redo()
    expect(vars()).toEqual({ a: '3', b: '4', m: '1' })
    expect(graph().items.map((i) => i.src)).toEqual(['y = a*x + b'])
  })
})

describe('the angle unit a preset or a link switches', () => {
  const angle = () => useSettings.getState().angle
  const preset = { exprs: ['y = sin(x)'], angle: 'RAD' } as Parameters<ReturnType<typeof graph>['loadPreset']>[0]
  const open = {
    preset: () => graph().loadPreset(preset),
    link: () => { useSettings.getState().set({ angle: 'RAD' }); const hash = encodeGraph(); useSettings.getState().set({ angle: 'DEG' }); openSharedGraph(hash) },
  }
  it.each(['preset', 'link'] as const)('comes back on undo and switches again on redo: %s', (from) => {
    open[from]()
    expect(angle()).toBe('RAD')
    graph().undo(); expect(angle()).toBe('DEG')
    graph().redo(); expect(angle()).toBe('RAD')
    graph().undo(); expect(angle()).toBe('DEG')
  })
  it('stays when it was chosen by hand afterwards', async () => {
    open.preset(); await Promise.resolve()
    useSettings.getState().set({ angle: 'GRAD' })
    graph().undo(); expect(angle()).toBe('GRAD')
    graph().redo(); expect(angle()).toBe('GRAD')
  })
  it('is left alone by undo of an ordinary step', async () => {
    open.preset(); await Promise.resolve()
    graph().add('y = 2'); useSettings.getState().set({ angle: 'DEG' })
    graph().undo(); expect(angle()).toBe('DEG')
  })
})

const format = { digits: 10, exact: true, polar: false, angle: 'RAD' as const }
const line = (src: string, angle: AngleMode = 'RAD') => evaluateLine(src, emptyEnv({ angle }))

describe('interval answers as plain text', () => {
  it.each([
    ['|sin(x)|=sin(x)', /^0 ≤ x ≤ π .*\(0 ≤ x ≤ 2π\)$/], ['|x|=x', 'x ≥ 0'], ['x^2<4', '-2 < x < 2'], ['x^2>4', 'x < -2 or x > 2'], ['|θ|=θ', 'θ ≥ 0'],
    ['2x^2<1', '-√2/2 < x < √2/2'], ['x^2<x+1', '(1-√5)/2 < x < (1+√5)/2'], ['x^2<1E-20', '-1E-10 < x < 1E-10'], ['x^2>=0', 'x ∈ ℝ'], ['x^2<-1', '∅'],
    ['abs(cos(x))=cos(x)', '0 ≤ x ≤ π/2 or 3π/2 ≤ x ≤ 2π (0 ≤ x ≤ 2π)'], ['x_1^2<4', '-2 < x_1 < 2'],
  ])('%s', (src, want) => {
    const plain = answer(line(src), format, en)!.plain
    if (typeof want === 'string') expect(plain).toBe(want); else expect(plain).toMatch(want)
    expect(answer(line(src), format, he)!.plain).toBe(plain.replaceAll(' or ', ' או '))
    expect(plain).not.toMatch(/[\\{}]|quad|left|right/)
  })
  it('reaches the exported history', () => {
    const csv = exportHistory('csv', [{ entry: { id: 'a', src: '|x|=x', at: 0, pinned: false, ansRef: null }, line: line('|x|=x') }], format, en)
    expect(csv).toContain('"|x|=x","x ≥ 0"')
  })
})

describe('no solution after a search', () => {
  it.each([
    ['e^x=-1', 'DEG', 'en', 'No solution', 'Searched between −100 and 100'], ['sin(x)=2', 'RAD', 'en', 'No solution', 'Searched between 0 and 6.283185307'],
    ['e^x=-1', 'DEG', 'he', 'אין פתרון', 'החיפוש נערך בין −100 ל־100'],
  ] as const)('says where: %s, %s, %s', (src, angle, lang, none, where) => {
    useSettings.getState().set({ lang })
    render(<Outcome line={line(src, angle)} />)
    expect(screen.getByText(none).parentElement!.textContent!.replace(/[\u2066\u2069]/g, '')).toBe(none + where)
  })
  it.each(['x=x+1', 'x^2=-1'])('says nothing of the kind when it is certain: %s', (src) => {
    render(<Outcome line={line(src)} />)
    expect(screen.queryByText(/Searched/)).toBeNull()
  })
})

describe('a formula that every value fits', () => {
  const show = (id: string, unknown: string, given: string[]) => {
    const { container } = render(<SolverForm f={FORMULAS.find((f) => f.id === id)!} unknown={unknown} onUnknown={() => {}} />)
    container.querySelectorAll('input').forEach((el, i) => fireEvent.change(el, { target: { value: given[i] } }))
    return container
  }
  it.each([
    ['growth-decay', 'q', ['0', '0', '5']], ['geometric-term', 'n', ['0', '0', '5']], ['geometric-sum', 'n', ['0', '0', '60']], ['linear-equation', 'x', ['0', '3', '3']],
  ])('says so once and shows no empty answer: %s for %s', (id, unknown, given) => {
    const box = show(id, unknown, given)
    expect(screen.getAllByText(/True for every value|Both sides are always equal/)).toHaveLength(1)
    expect(box.querySelector('.text-xl')).toBeNull()
  })
  it.each([['growth-decay', 't', ['0', '2', '1E9']], ['combinations', 'n', ['0', '1E9']]])('is not claimed because the values tried are too small: %s for %s', (id, unknown, given) => {
    show(id, unknown, given)
    expect(screen.getByRole('alert').textContent).toContain('No solution fits')
  })
  it('is not claimed when only 0 fits, times a power too small to hold', () => {
    const box = show('growth-decay', 'M_0', ['0', '1E-200', '60'])
    expect(box.querySelector('.text-xl')!.textContent).toMatch(/=0/)
    expect(screen.queryByText(/every/)).toBeNull()
  })
})

describe('memory recalled in plain digits', () => {
  it.each([
    [8.1e-8, '', '0.000000081'], [-1.5e-7, '', '(-0.00000015)'], [1e21, '2*', '2*1000000000000000000000'], [8.1e-8, '3', '3(0.000000081)'], [8.1e-8, 'a', 'a(0.000000081)'],
    [8.1e-8, 'Ans', 'Ans(0.000000081)'], [8.1e-8, '(1+1)', '(1+1)(0.000000081)'], [5, '2E', '2E5'], [9007199254740991, '', '9007199254740991'], [2 / 3, '', '0.6666666666666666'],
  ])('%s after "%s"', (m, before, want) => {
    act(() => useCalc.getState().setMemory(m))
    render(<Keypad />)
    act(() => useCalc.getState().setInput(before))
    fireEvent.click(screen.getByRole('button', { name: 'Recall memory' }))
    expect(useCalc.getState().input).toBe(want)
  })
  it.each([1.602e-19, 1 / 3e8, 6.02214076e23, Number.MAX_VALUE, 5e-324])('loses nothing of %s', (m) => {
    act(() => useCalc.getState().setMemory(m))
    render(<Keypad />)
    fireEvent.click(screen.getByRole('button', { name: 'Recall memory' }))
    const o = line(useCalc.getState().input).outcome
    expect(o.kind === 'value' && o.value).toBe(m)
  })
})

describe('a pasted number such as 1.5e-7', () => {
  const sci = (src: string) => line(src).diagnostics.filter((d) => d.code === 'E_LOOKS_SCI')
  it.each([
    ['1.5e-7', '1.5E-7', 1.5 * Math.E - 7], ['1e+21', '1E21', Math.E + 21], ['2e-1', '2E-1', 2 * Math.E - 1], ['2e+1', '2E1', 2 * Math.E + 1], ['.5e-3', '.5E-3', 0.5 * Math.E - 3],
    ['3*(1.5e-7)', '3*(1.5E-7)', 3 * (1.5 * Math.E - 7)], ['4+2e-3*5', '4+2E-3*5', 4 + 2 * Math.E - 15],
  ])('%s keeps its value and is offered as %s', (src, want, value) => {
    const [d, ...more] = sci(src)
    expect([d.severity, more.length]).toEqual(['warning', 0])
    const o = line(src).outcome
    expect(o.kind === 'value' && o.value).toBeCloseTo(value, 9)
    let out = ''
    render(<ErrorHelper src={src} diagnostics={line(src).diagnostics} onChange={(s) => { out = s }} />)
    fireEvent.click(screen.getByRole('button', { name: /^Write / }))
    expect(out).toBe(want)
    expect(line(out).diagnostics).toEqual([])
  })
  it('is read as a power of ten after the repair', () => {
    for (const [src, v] of [['1.5E-7', 1.5e-7], ['1E21', 1e21]] as const) { const o = line(src).outcome; expect(o.kind === 'value' && o.value).toBe(v) }
  })
  it.each(['2e', '2e^x', '3e+x', '2e*5', '2e^3', '2e - 3', '2 e-3', '2e+3x', '2e-1.5', 'e-3', '1.5E-7', '1e5', '1e21', '2e^-3', '2e+(3)', 'x2e-3', '2e/3'])('no warning for %s', (src) => {
    expect(sci(src)).toEqual([])
  })
  it('stays silent where a field already reads it as a power of ten', () => {
    render(<MatrixTool />)
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: '1.5e-7' } })
    expect(screen.queryByText(/power of ten/)).toBeNull()
  })
})

describe('a large result copied from the app leads back to n', () => {
  const env = emptyEnv({ angle: 'DEG' })
  const calc = (a: string, q: string, n: number) => ({ 'geometric-term': `${a}*${q}^(${n}-1)`, 'geometric-sum': `${a}*(${q}^${n}-1)/(${q}-1)` })
  const find = (id: string, given: Record<string, string>): number[] | string => {
    try { const a = solveFor(FORMULAS.find((f) => f.id === id)!, 'n', given, env); return a.kind === 'solved' ? a.result.solutions.map((s) => s.value) : a.kind } catch { return 'none' }
  }
  /** Every result between 10^7 and 10^12 that is not whole but shown without a decimal point, as text from the code that shows it. */
  const copies = (['geometric-term', 'geometric-sum'] as const).flatMap((id) => [['1000000', '1.5'], ['50000', '1.5'], ['7', '1.2'], ['50000', '1.2'], ['64', '1.8']].flatMap(([a, q]) => Array.from({ length: 140 }, (_, i) => i + 3).flatMap((n) => {
    const o = evaluateLine(calc(a, q, n)[id], env).outcome
    if (o.kind !== 'value' || typeof o.value !== 'number' || Number.isInteger(o.value) || o.value < 1e7 || o.value >= 1e12) return []
    const res = id === 'geometric-term' ? 'a_n' : 'S_n'
    const f = solveFor(FORMULAS.find((x) => x.id === id)!, res, { a_1: a, q, n: String(n) }, env)
    if (f.kind !== 'solved') throw new Error(`no ${res} for n = ${n}`)
    const [s] = f.result.solutions
    // The calculator, the answer of the form, and the last step of its working, which has fewer digits.
    const texts = [answer(evaluateLine(calc(a, q, n)[id], env), format, en)!.plain, present(s.value, s.exact, format).plain, f.result.steps.at(-1)!.latex!.replace(/^.*?=/, '').replace(/\\approx.*/, '')]
    return [...new Set(texts)].filter((text) => /^\d+$/.test(text)).map((text) => ({ id, given: { a_1: a, q }, res, n, text }))
  })))
  it('for every digit count from 8 to 12', () => {
    expect(new Set(copies.map((c) => c.text.length))).toEqual(new Set([8, 9, 10, 11, 12]))
    expect(copies.filter((c) => String(find(c.id, { ...c.given, [c.res]: c.text })) !== String(c.n)).map((c) => `${c.id} ${c.text}`)).toEqual([])
  })
  it('but one that is 1 or 2 off does not', () => {
    const moved = copies.filter((_, i) => i % 4 === 0).flatMap((c) => [-2, -1, 1, 2].map((d) => ({ ...c, text: String(Number(c.text) + d) })))
      // With zeros after the tenth digit it is a number rounded to ten digits, which was accepted before.
      .filter((c) => !/^\d{10}0+$/.test(c.text))
    expect(moved.length).toBeGreaterThan(200)
    expect(moved.filter((c) => find(c.id, { ...c.given, [c.res]: c.text }) !== 'none').map((c) => `${c.id} ${c.text}`)).toEqual([])
  })
  it('nor does a whole number beside a whole result', () => {
    expect(find('arithmetic-term', { a_n: '99999999997', a_1: '997', d: '99999999' })).toEqual([1001])
    for (const a_n of ['99999999996', '99999999998', '99999999999']) expect(find('arithmetic-term', { a_n, a_1: '997', d: '99999999' })).toBe('none')
    expect(find('combinations', { C: '13983816', k: '6' })).toEqual([49])
    for (const C of ['13983815', '13983817']) expect(find('combinations', { C, k: '6' })).toBe('none')
  })
})
