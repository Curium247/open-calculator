// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { ExpressionList } from '@/components/graphing/ExpressionList'
import { areaBetween, plotOf, signedArea, slopeOf } from '@/components/graphing/live'
import { buildScene } from '@/components/graphing/scene'
import { classify, type Curve } from '@/engine/graph/classify'
import { SvgPainter, type Painter } from '@/engine/graph/paint'
import { drawScene, type Palette } from '@/engine/graph/render'
import { HOME, STATS_DEFAULT, useGraph } from '@/store/graph'
import { useCalc } from '@/store/calculator'
import { useSettings } from '@/store/settings'
import { decodeGraph, encodeGraph } from '@/store/share'
import { currentEnv, useVars } from '@/store/variables'

const g = () => useGraph.getState()
const fn = (src: string) => (classify(src, {}, 'RAD', new Set()).curve as Extract<Curve, { kind: 'function' }>).f
const grips = () => buildScene(currentEnv().env, { ...g().view, w: 800, h: 600 }, { curves: Array(8).fill('#000') } as unknown as Palette, false).grips
beforeEach(() => {
  useVars.setState({ defs: [] })
  useGraph.setState({ items: [], past: [], future: [], selected: null, view: HOME, lockAspect: true, stats: STATS_DEFAULT, size: { w: 800, h: 600 } })
})

describe('areas and slopes', () => {
  it('adds up steps and long ranges', () => {
    expect(signedArea(fn('sin(x)'), 0, 2000)).toBeCloseTo(1 - Math.cos(2000), 6)
    expect(signedArea(fn('x-floor(x)'), 0, 50.3)).toBeCloseTo(25.045, 6)
  })
  it('still calls a divergent area undefined', () => { for (const s of ['1/x', '1/x^2']) expect(signedArea(fn(s), -1, 2)).toBeNaN() })
  it('counts every piece between two curves', () => {
    expect(areaBetween(fn('sin(x)'), () => 0, 0, 400)).toBeCloseTo(254 + 1 - Math.cos(400 - 127 * Math.PI), 5)
    expect(areaBetween(fn('x-floor(x)'), () => 0.5, 0, 3)).toBeCloseTo(0.75, 6)
  })
  const slope = (src: string, x: number) => { const c = plotOf(src, currentEnv().env).curve as Extract<Curve, { kind: 'function' }>; return slopeOf(c, 'RAD').f(x) }
  it.each([['floor(x)', 0], ['sign(x)', 0], ['max(x,1)', 1], ['piecewise(x<1, x, x+3)', 1]])('%s has no slope at %d', (src, x) => expect(slope(src, x)).toBeNaN())
  it('differentiates y = t²', () => expect(slope('y=t^2', 3)).toBeCloseTo(6, 6))
})

describe('the view', () => {
  it('stays where numbers are still distinct', () => {
    g().setView({ cx: 1e9, ux: 1e-9, uy: 1e-9 })
    expect(g().view.cx + g().view.ux).not.toBe(g().view.cx)
    g().setView({ cx: NaN, ux: Infinity })
    expect(Object.values(g().view).every(Number.isFinite)).toBe(true)
  })
  it('gives the equations their view back after a distribution', () => {
    const view = { cx: 3, cy: 1, ux: 0.05, uy: 0.05 }
    g().setView(view)
    g().setStats({ mode: 'normal', mu: 100, sigma: 15 })
    g().setOption({ lockAspect: false })
    g().fit(40, 160, 0, 0.03)
    const { bounds } = decodeGraph(encodeGraph())!
    expect(bounds![1]).toBeCloseTo(3 + 400 * 0.05, 9)
    g().setStats({ mode: 'off' })
    expect(g().view).toEqual(view)
    expect(g().lockAspect).toBe(true)
  })
  it('shows equations that are loaded or typed while a distribution is open', () => {
    g().setStats({ mode: 'normal' })
    g().replaceAll({ items: [], view: HOME })
    expect(g().stats.mode).toBe('off')
    g().setStats({ mode: 'normal' })
    render(<ExpressionList />)
    const box = screen.getAllByRole('textbox')[0]
    fireEvent.change(box, { target: { value: 'y=x' } })
    fireEvent.submit(box)
    expect(g().items).toHaveLength(1)
    expect(g().stats.mode).toBe('off')
  })
})

describe('what reaches the canvas', () => {
  const draw = (g2: Painter) => { const { scene, shapes } = buildScene(currentEnv().env, { ...g().view, w: 800, h: 600 }, { curves: Array(8).fill('#000'), ink: '#111', paper: '#fff' } as unknown as Palette, false); drawScene(g2, scene, shapes) }
  /** Lines running the full width of the picture, at one height. */
  const level = () => { const p = new SvgPainter(800, 600); draw(p); return [...p.toString().matchAll(/M(-?[\d.]+) (-?[\d.]+)L(-?[\d.]+) (-?[\d.]+)"/g)].map((m) => m.slice(1).map(Number)).filter(([a, b, c, d]) => c - a > 790 && Math.abs(b - d) < 0.1).map(([, y]) => y) }
  it.each([['y=0.2x^2+0.16x+2.232', -0.4, 2.2], ['y=sin(x)', Math.PI / 2, 1]])('draws the level tangent of %s', (src, tangent, y) => {
    useSettings.setState({ angle: 'RAD' })
    g().add(src, { tangent })
    for (let k = 0; k < 40; k++) {
      g().setView({ cx: k * 0.037, cy: 0, ux: 0.025, uy: 0.025 })
      expect(level().some((q) => Math.abs(q - (300 - y / 0.025)) < 0.1)).toBe(true)
    }
  })
  it('writes numbers left to right on a Hebrew page', () => {
    g().add('y=x')
    const seen: string[] = []
    const p = new SvgPainter(800, 600)
    p.direction = 'inherit'
    p.fillText = (s) => { seen.push(`${p.direction} ${s}`) }
    draw(p)
    expect(seen).toContain('ltr −2')
    expect(seen.every((s) => s.startsWith('ltr '))).toBe(true)
  })
})

describe('a row of the list', () => {
  it('starts an area in the middle of what is on screen', () => {
    g().select(g().add('y=x^2'))
    render(<ExpressionList />)
    act(() => g().setView({ cx: 100 }))
    fireEvent.click(screen.getByRole('button', { name: 'Area' }))
    const [a, b] = g().items[0].integral!
    expect(b).toBeGreaterThan(a)
    expect(a).toBeGreaterThan(90)
    expect(b).toBeLessThan(110)
  })
  it('hands f(x) = x² to the calculator as one equation', () => {
    g().add('f(x) = x^2')
    render(<ExpressionList />)
    const menu = screen.getByRole('button', { name: 'More' })
    fireEvent.pointerDown(menu, { button: 0 })
    fireEvent.click(menu)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Evaluate in Standard' }))
    expect(useCalc.getState().input).toBe('x^2 = 0')
  })
})

describe('dragging on the canvas', () => {
  it('keeps the tangent when the pointer crosses a gap', () => {
    const id = g().add('y=1/x', { tangent: 1 })
    g().select(id)
    grips().find((q) => q.role === 'tangent')!.drag(0, 0)
    expect(g().items[0].tangent).toBe(1)
  })
  it('does not overwrite a variable defined by a formula', () => {
    useVars.getState().setVar('k', '1')
    useVars.getState().setVar('h', '2k')
    const id = g().add('y=(x-h)^2')
    g().select(id)
    grips().find((q) => q.role === 'vertex')?.drag(4, 1)
    expect(useVars.getState().defs.find((d) => d.name === 'h')!.expr).toBe('2k')
  })
  it('undoes and redoes the variables a handle moved', () => {
    useVars.getState().setVar('h', '1')
    const id = g().add('y=(x-h)^2')
    g().select(id)
    const h = () => useVars.getState().defs[0].expr
    act(() => { g().checkpoint({ fresh: true }); grips().find((q) => q.role === 'vertex')!.drag(3, 0) })
    expect(h()).toBe('3')
    g().undo()
    expect(h()).toBe('1')
    g().redo()
    expect(h()).toBe('3')
  })
})

describe('presets and the variables already stored', () => {
  const vars = () => Object.fromEntries(useVars.getState().defs.map((d) => [d.name, d.expr]))
  const preset = { exprs: ['y = a(x - h)^2'], sliders: { a: [1, -5, 5, 0.1], h: [2, -5, 5, 0.1] } } as Parameters<ReturnType<typeof g>['loadPreset']>[0]
  it('gives them back on undo and takes them again on redo', () => {
    useVars.getState().setVar('a', '7')
    g().loadPreset(preset)
    expect(vars()).toEqual({ a: '1', h: '2' })
    g().undo()
    expect(vars()).toEqual({ a: '7' })
    expect(useVars.getState().defs[0].slider).toBeUndefined()
    g().redo()
    expect(vars()).toEqual({ a: '1', h: '2' })
  })
  it('leaves other variables and later steps alone', async () => {
    useVars.getState().setVar('a', '7')
    useVars.getState().setVar('b', '1')
    g().loadPreset(preset)
    await Promise.resolve()
    useVars.getState().setVar('b', '5')
    useVars.getState().setVar('c', '3')
    g().undo()
    expect(vars()).toEqual({ a: '7', b: '5', c: '3' })
    // An ordinary edit made from here restores nothing but itself.
    g().add('y=x')
    useVars.getState().setVar('a', '9')
    g().undo()
    expect(vars().a).toBe('9')
  })
})
