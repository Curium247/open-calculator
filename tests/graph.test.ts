import { describe, expect, it } from 'vitest'
import { classify } from '@/engine/graph/classify'
import { analyze, intersections } from '@/engine/graph/features'
import { handlesFor } from '@/engine/graph/handles'
import { SvgPainter } from '@/engine/graph/paint'
import { drawScene, join, toScreen, toWorld, trace, type Scene, type Viewport } from '@/engine/graph/render'
import { polarTurns, sampleFunction } from '@/engine/graph/sample'
import { angleTicks, decimalTicks } from '@/engine/graph/ticks'
import { parse } from '@/engine/parser'

const none = new Set<string>()
const of = (src: string, scope = {}) => classify(src, scope, 'RAD', new Set(Object.keys(scope)))
const view: Viewport = { cx: 0, cy: 0, ux: 1 / 40, uy: 1 / 40, w: 800, h: 600 }

describe('classifying what to draw', () => {
  it.each([['y = x^2', 'function'], ['x^2 - 4', 'function'], ['f(x) = sin(x)', 'function'], ['x = 3', 'function'], ['x^2 + y^2 = 9', 'implicit'], ['y < sin(x)', 'region'], ['r = 1 + cos(θ)', 'polar'], ['(cos(t), sin(t))', 'parametric'], ['(1,2), (3,4)', 'points']])('%s → %s', (src, kind) => expect(of(src).curve?.kind).toBe(kind))
  it('explains what it cannot draw', () => { const p = of('y = k*x'); expect(p.curve === null || p.diagnostics.length > 0).toBe(true) })
})
describe('features', () => {
  const f = analyze((x) => x ** 3 - 3 * x, -5, 5)
  const at = (k: string) => f.points.filter((p) => p.kind === k).map((p) => [p.x, p.y].map((v) => Math.round(v * 1e5) / 1e5 + 0))
  it('roots, extrema, inflection and intercept of a cubic', () => {
    expect(at('max')).toEqual([[-1, 2]]); expect(at('min')).toEqual([[1, -2]])
    const r = f.points.filter((p) => p.kind === 'root').map((p) => p.x); expect(r).toHaveLength(3); [-Math.sqrt(3), 0, Math.sqrt(3)].forEach((w, i) => expect(r[i]).toBeCloseTo(w, 5))
    expect(at('inflection')).toEqual([[0, 0]])
  })
  it('asymptotes', () => {
    const g = analyze((x) => (2 * x + 1) / (x - 3), -20, 20)
    expect(g.vertical[0]).toBeCloseTo(3, 4); expect(g.horizontal[0]).toBeCloseTo(2, 3)
    const o = analyze((x) => x + 1 / x, -20, 20).oblique; expect(o[0].m).toBeCloseTo(1, 3); expect(o[0].b).toBeCloseTo(0, 2)
  })
  it('intersections', () => expect(intersections((x) => x * x, (x) => x + 2, -10, 10).map((p) => Math.round(p.x * 1e6) / 1e6)).toEqual([-1, 2]))
})
describe('sampling', () => {
  it('breaks the line at poles and gaps in the domain', () => {
    expect(sampleFunction((x) => 1 / x, -4, 4, 400, 15).length).toBeGreaterThanOrEqual(2)
    const s = sampleFunction((x) => Math.sqrt(x), -4, 4, 400, 15); expect(s).toHaveLength(1); expect(Math.abs(s[0][0])).toBeLessThan(0.03)
  })
  it('keeps a steep continuous curve whole', () => expect(sampleFunction((x) => 40 * Math.sin(x), -6, 6, 800, 15)).toHaveLength(1))
  it('goes round a polar curve as often as it needs', () => { expect(polarTurns((t) => 1 + Math.cos(t), 2 * Math.PI)).toBe(1); expect(polarTurns((t) => Math.cos(t / 2), 2 * Math.PI)).toBe(2) })
  it('traces an implicit circle at the right radius', () => {
    const s = trace(of('x^2 + y^2 = 9').curve!, view, 'RAD')
    const seg = s.segments[0]
    expect(seg.length).toBeGreaterThan(100)
    for (let i = 0; i < seg.length; i += 2) expect(Math.hypot(seg[i], seg[i + 1])).toBeCloseTo(3, 2)
    const loops = join(seg); expect(loops).toHaveLength(1)
  })
})
describe('axes', () => {
  it('uses 1-2-5 steps', () => { for (const u of [1e-5, 0.003, 0.025, 1, 70]) expect([1, 2, 5]).toContain(Number(String(decimalTicks(u).major.toExponential()).split('e')[0])) })
  it('labels multiples of π', () => { const t = angleTicks(1 / 60, 'RAD'); expect(t.label(Math.PI)).toBe('π'); expect(t.label(-Math.PI)).toMatch(/π/); expect(t.label(0)).toBe('0') })
  it('converts between screen and world and back', () => { const v = { ...view, cx: 3, cy: -1 }; const [x, y] = toWorld(v, ...toScreen(v, 1.25, -2.5)); expect(x).toBeCloseTo(1.25, 10); expect(y).toBeCloseTo(-2.5, 10) })
})
describe('drag handles rewrite the equation', () => {
  const move = (src: string, i: number, x: number, y: number, scope = {}) => handlesFor(src, parse(src, new Set(Object.keys(scope))).node!, scope, 'RAD')[i].drag(x, y, (v) => Math.round(v * 100) / 100)
  it('parabola vertex', () => expect(move('y = (x - 1)^2 - 2', 0, -2, 1).src).toBe('y = (x + 2)^2 + 1'))
  it('slider-driven vertex moves the sliders, not the text', () => expect(move('y = a(x - h)^2 + k', 0, 4, -3, { a: 1, h: 0, k: 0 }).vars).toMatchObject({ h: 4, k: -3 }))
  it('circle centre', () => { const s = move('(x - 1)^2 + (y - 2)^2 = 9', 0, 3, -1).src!; const c = of(s).curve!; if (c.kind !== 'implicit') throw new Error(c.kind); expect(c.F(6, -1)).toBeCloseTo(0, 9); expect(c.F(3, 2)).toBeCloseTo(0, 9) })
  it('every handle sits on the curve it controls', () => { for (const h of handlesFor('y = 2x - 1', parse('y = 2x - 1', none).node!, {}, 'RAD')) expect(h.y).toBeCloseTo(2 * h.x - 1, 9) })
})
it('exports well-formed SVG', () => {
  const p = new SvgPainter(800, 600)
  const layers = ['y = x^2', 'y < sin(x)', 'x^2 + y^2 = 9'].map((s) => ({ curve: of(s).curve!, color: '#1d3fbb', width: 2 }))
  const scene: Scene = { view, palette: { paper: '#fff', ink: '#111', muted: '#666', rule: '#eee', rule2: '#ddd', axis: '#444', accent: '#1d3fbb', curves: [] }, angle: 'RAD', grid: true, piTicks: true, layers, areas: [{ top: (x) => x, bottom: () => 0, a: 0, b: 2, color: '#c2273d' }], guides: [{ x: 1, color: '#444' }, { m: 1, b: 0, color: '#444' }], lines: [{ m: 1, b: 2, color: '#444' }], dots: [{ x: 0, y: 0, color: '#1d3fbb', shape: 'handle' }] } satisfies Scene
  drawScene(p, scene, layers.map((l) => trace(l.curve, view, 'RAD')))
  const svg = p.toString()
  expect(svg).toMatch(/^<svg[\s\S]*<\/svg>$/); expect(svg).not.toMatch(/NaN|undefined|Infinity/)
})
