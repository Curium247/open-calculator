import { describe, expect, it } from 'vitest'
import { classify, type Curve } from '@/engine/graph/classify'
import { analyze, type FeatureKind } from '@/engine/graph/features'
import { handlesFor } from '@/engine/graph/handles'
import { trace } from '@/engine/graph/render'
import { decimalTicks } from '@/engine/graph/ticks'
import type { Scope } from '@/engine/compile'
import { parse } from '@/engine/parser'

type Angle = 'RAD' | 'DEG'
const plot = (src: string, scope: Scope = {}, angle: Angle = 'RAD') => classify(src, scope, angle, new Set(Object.keys(scope)))
const fn = (src: string, angle: Angle = 'RAD') => (plot(src, {}, angle).curve as Extract<Curve, { kind: 'function' }>).f
const VIEW = { cx: 0, cy: 0, ux: 0.025, uy: 0.025, w: 800, h: 600 }
const found = (src: string, kinds: FeatureKind[], a = -10.03, b = 10.07) => analyze(fn(src), a, b).points.filter((p) => kinds.includes(p.kind)).map((p) => p.x).sort((p, q) => p - q)
const near = (got: number[], want: number[], digits = 4) => { expect(got).toHaveLength(want.length); want.forEach((x, i) => expect(got[i]).toBeCloseTo(x, digits)) }

describe('what kind of curve an equation is', () => {
  it.each([['x^2+y^2=r^2', 'r'], ['y=r*x', 'r'], ['y=t*x', 't']])('%s offers a slider for %s', (src, name) => expect(plot(src).missing).toContain(name))
  it('reads y(x) and f(t) as function definitions', () => {
    expect(fn('y(x)=x^2')(3)).toBe(9)
    expect(plot('f(t)=t^2').missing).toEqual([])
  })
  it('does not take a triple for a curve', () => expect(plot('(1,2,3)').curve).toBeNull())
})

describe('key points', () => {
  it('invents none on steps, corners and jumps', () => {
    expect(found('floor(x)', ['max', 'min'])).toEqual([])
    expect(found('x-floor(x)', ['max'])).toEqual([])
    expect(found('min(x,3)', ['max'])).toEqual([])
    expect(found('floor(x)+0.5', ['root'])).toEqual([])
    expect(found('|x|/x', ['root'])).toEqual([])
    expect(found('|x^2-4|', ['inflection'])).toEqual([])
    expect(found('e^(1/x)', ['root', 'max'])).toEqual([])
  })
  it('takes a root at a join only if the curve reaches it', () => {
    for (const h of [1, -1]) near(found(`piecewise(x<${h}, x^2-1, x+7)`, ['root'], -10.03, 5.07), h === 1 ? [-1] : [])
    near(found('piecewise(x<=1, x^2-1, x+7)', ['root']), [-1, 1])
    near(found('piecewise(x<=1/3, 3x-1, 5)', ['root']), [1 / 3])
    near(found('cbrt(x)', ['root']), [0])
  })
  it('finds roots at the edge of the domain', () => {
    near(found('sqrt(x-1)', ['root']), [1])
    near(found('sqrt(4-x^2)', ['root']), [-2, 2])
    near(found('x*sqrt(4-x^2)', ['root']), [-2, 0, 2])
  })
  it('finds a root squeezed between two poles', () => near(found('1/(x-2)+1/(x-2.05)', ['root']), [2.025]))
  it('finds asymptotes that are approached slowly', () => {
    const horizontal = (src: string, angle: Angle = 'RAD') => analyze(fn(src, angle), -10.03, 10.07).horizontal
    near([...horizontal('arctan(x)', 'DEG')].sort((p, q) => p - q), [-90, 90], 2)
    near(horizontal('1/sqrt(x)'), [0], 2)
    near(horizontal('1000x/(x^2+1)'), [0], 2)
    near(analyze(fn('e^(1/x)'), -10.03, 10.07).vertical, [0])
  })
})

describe('drawing', () => {
  /** Largest distance between neighbouring sample angles of a circle that has any ink. */
  const gap = (s: Float64Array) => {
    const at = [...new Set(Array.from({ length: s.length / 2 }, (_, i) => Math.round((Math.atan2(s[2 * i + 1], s[2 * i]) * 180) / Math.PI)))].sort((p, q) => p - q)
    return Math.max(...at.slice(1).map((v, i) => v - at[i]))
  }
  it('closes large circles', () => {
    const { segments } = trace(plot('x^2+y^2=1000000').curve!, { ...VIEW, ux: 4, uy: 4 }, 'RAD')
    expect(gap(segments[0])).toBeLessThan(4)
  })
  it('draws a curve that only touches zero', () => expect(trace(plot('(x-y)^2=0').curve!, VIEW, 'RAD').segments[0].length).toBeGreaterThan(400))
  it('does not join the two sides of a small jump', () => {
    const { lines } = trace(plot('y=floor(x)/5').curve!, VIEW, 'RAD')
    const joined = lines.some((l) => { for (let i = 3; i < l.length; i += 2) if (Math.abs(l[i] - l[i - 2]) > 0.15) return true; return false })
    expect(joined).toBe(false)
  })
  it('borders a region only where its other conditions hold', () => {
    const { segments } = trace(plot('0<y<x').curve!, VIEW, 'RAD')
    const ys = segments.flatMap((e) => [...e].filter((_, i) => i % 2))
    expect(ys.length).toBeGreaterThan(0)
    expect(Math.min(...ys)).toBeGreaterThan(-0.3)
  })
  it('follows a line given by a parameter until it leaves the view', () => {
    const { lines } = trace(plot('(t/10, t/20)').curve!, VIEW, 'RAD')
    expect(Math.max(...lines.flatMap((l) => [...l].filter((_, i) => i % 2 === 0)))).toBeGreaterThan(10)
  })
  it('turns a polar curve until it closes', () => {
    const { lines } = trace(plot('r=3cos(θ/5)').curve!, VIEW, 'RAD')
    const last = lines.at(-1)!
    expect(Math.hypot(last.at(-2)! - lines[0][0], last.at(-1)! - lines[0][1])).toBeLessThan(0.05)
  })
  it('takes both branches at an asymptote to the edge of the view', () => {
    const { lines } = trace(plot('y=tan(x)').curve!, { ...VIEW, ux: 0.5, uy: 0.5 }, 'RAD')
    const branch = lines.find((l) => l[0] > -1.6 && l[0] < 1.5)!
    expect(branch[1]).toBeLessThan(-150)
    expect(branch.at(-1)).toBeGreaterThan(150)
  })
  it('bounds the work on a spiral however far the view is zoomed out', () => {
    let calls = 0
    const c = plot('(t*cos(t), t*sin(t))').curve as Extract<Curve, { kind: 'parametric' }>
    const spiral: Curve = { ...c, x: (t) => { calls++; return c.x(t) } }
    // Enough of it to fill the view while its turns can still be told apart.
    const { lines } = trace(spiral, { ...VIEW, ux: 0.5, uy: 0.5 }, 'RAD')
    expect(Math.max(...lines.map((l) => l.reduce((m, v) => Math.max(m, v), 0)))).toBeGreaterThan(200)
    for (const u of [10, 100, 1000, 1e4, 1e8]) {
      calls = 0
      trace(spiral, { ...VIEW, ux: u, uy: u }, 'RAD')
      expect(calls).toBeLessThan(140_000)
    }
  })
  it('bounds the work on a path that winds very fast', () => {
    let calls = 0
    trace({ kind: 'parametric', x: (t) => { calls++; return 100 * Math.cos(1e5 * t) }, y: (t) => 100 * Math.sin(1.1e5 * t) } as Curve, { ...VIEW, ux: 0.25, uy: 0.25 }, 'RAD')
    expect(calls).toBeLessThan(140_000)
  })
  it('labels neighbouring ticks apart far from the origin', () => {
    const { major, label } = decimalTicks(0.025)
    const labels = [-1, 0, 1].map((k) => label(1e6 + k * major))
    expect(new Set(labels).size).toBe(3)
  })
})

describe('dragging handles', () => {
  const drag = (src: string, role: string, x: number, y: number, scope: Scope = {}) => handlesFor(src, parse(src).node!, scope, 'RAD').find((h) => h.role === role)?.drag(x, y, (v) => v)
  it('never writes numbers the parser reads differently', () => {
    const src = drag('y = (x-1)^2', 'vertex', 1e-7, 0)!.src!
    expect(src).not.toMatch(/\de/)
    expect(fn(src)(1e-7)).toBeCloseTo(0, 12)
  })
  it('leaves a stored x alone', () => {
    const e = drag('y = x^2 + x', 'vertex', 1, 2, { x: 5 })
    expect(e?.vars?.x).toBeUndefined()
    expect(fn(e!.src!)(1)).toBeCloseTo(2, 9)
  })
  it('keeps the vertex form when the constant comes first', () => {
    expect(drag('y = 2 - (x-1)^2', 'vertex', 2, 3)!.src).toBe('y = -(x - 2)^2 + 3')
    expect(drag('y = 2 + 3(x-1)^2', 'vertex', 2, 3)!.src).toBe('y = 3(x - 2)^2 + 3')
  })
  it('keeps a slope written as a fraction', () => expect(drag('y = x/2 + 1', 'intercept', 0, 4)!.src).toBe('y = x/2 + 4'))
})
