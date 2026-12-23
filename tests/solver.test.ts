import { describe, expect, it } from 'vitest'
import { FORMULAS } from '@/data/bagrutFormulas'
import { convert, UNITS } from '@/data/units'
import type { RelNode } from '@/engine/ast'
import { hintSteps } from '@/engine/calc'
import { emptyEnv } from '@/engine/evaluate'
import { toPlain } from '@/engine/exact'
import { solveFormula } from '@/engine/formulaSolver'
import { inverseNormal, normalCdf } from '@/engine/numeric'
import { parse } from '@/engine/parser'
import { solveSystem } from '@/engine/solver'
import { deg, run } from './helpers'

const roots = (src: string, env = deg) => { const o = run(src, env).outcome; if (o.kind !== 'equation') throw new Error(o.kind); return o.result.solutions.map((s) => s.value) }
const sys = (...eqs: string[]) => solveSystem(eqs.map((e) => parse(e).node as RelNode), ['x', 'y', 'z'].slice(0, eqs.length), deg)
const by = (id: string, unknown: string, given: Record<string, string>) => {
  const f = FORMULAS.find((x) => x.id === id)
  if (!f) throw new Error(`no formula ${id}`)
  return solveFormula(f.equation!, unknown, given, f.vars.find((v) => v.name === unknown)!, deg).solutions.map((s) => s.value)
}

describe('equations', () => {
  it('linear, quadratic and cubic', () => { expect(roots('2x + 3 = 11')).toEqual([4]); expect(roots('x^2 - 5x + 6 = 0')).toEqual([2, 3]); expect(roots('x^2 = 4x - 4')).toEqual([2]); roots('x^3 - 6x^2 + 11x - 6 = 0').forEach((r, i) => expect(r).toBeCloseTo(i + 1, 8)) })
  it('reports no real roots, and finds the complex pair when allowed', () => { expect(roots('x^2 + 4 = 0')).toEqual([]); expect(roots('x^2 + 4 = 0', emptyEnv({ complex: true }))).toHaveLength(2) })
  it('rejects roots that make a denominator vanish', () => expect(roots('(x^2-1)/(x-1) = 0')).toEqual([-1]))
  it('shows its work', () => expect(hintSteps(run('x^2 - 5x + 6 = 0'), deg).length).toBeGreaterThan(2))
})
describe('systems', () => {
  it('2×2 and 3×3', () => {
    expect(sys('2x+3y=12', 'x-y=1').values.map((v) => v.sol.value)).toEqual([3, 2])
    expect(sys('x+y+z=6', '2x-y+z=3', 'x+2y-z=2').values.map((v) => v.sol.value)).toEqual([1, 2, 3])
    expect(sys('3x+y=1', 'x-y=0').values.map((v) => toPlain(v.sol.exact!))).toEqual(['1/4', '1/4'])
  })
  it('tells none from infinitely many', () => { expect(sys('x+y=1', 'x+y=2').status).toBe('none'); expect(sys('x+y=1', '2x+2y=2').status).toBe('infinite') })
})
describe('Bagrut formulas', () => {
  const near = (got: number[], want: number[]) => { expect(got).toHaveLength(want.length); [...got].sort((a, b) => a - b).forEach((g, i) => expect(g).toBeCloseTo(want[i], 6)) }
  it('law of cosines finds a side and an angle', () => { near(by('law-of-cosines', 'c', { a: '3', b: '8', 'γ': '60' }), [7]); near(by('law-of-cosines', 'γ', { a: '3', b: '4', c: '5' }), [90]) })
  it('law of sines returns both triangles in the ambiguous case', () => {
    const f = FORMULAS.find((x) => x.id === 'law-of-sines')!
    const angle = f.vars.find((v) => v.angle)!.name
    const given = Object.fromEntries(f.vars.filter((v) => v.name !== angle).map((v) => [v.name, v.angle ? '30' : '']))
    const sides = f.vars.filter((v) => !v.angle).map((v) => v.name)
    given[sides[0]] = '8'; given[sides[1]] = '5'
    const s = by('law-of-sines', angle, given)
    s.forEach((x) => expect([53.130102, 126.869898].some((w) => Math.abs(w - x) < 1e-5), String(x)).toBe(true))
    expect(s).toHaveLength(2)
  })
  it('normal probabilities and z-scores', () => { expect(normalCdf(-1, 1)).toBeCloseTo(0.6826895, 6); expect(normalCdf(-Infinity, 1.96)).toBeCloseTo(0.9750021, 6); expect(inverseNormal(0.975)).toBeCloseTo(1.959964, 5) })
})
describe('units', () => {
  it('known conversions', () => {
    const go = (k: keyof typeof UNITS, x: number, a: string, b: string) => convert(x, UNITS[k].find((u) => u.id === a)!, UNITS[k].find((u) => u.id === b)!)
    expect(go('angle', 180, 'deg', 'rad')).toBeCloseTo(Math.PI, 12); expect(go('temperature', 100, 'c', 'f')).toBeCloseTo(212, 9); expect(go('temperature', -40, 'f', 'c')).toBeCloseTo(-40, 9); expect(go('speed', 36, 'kmh', 'ms')).toBeCloseTo(10, 12); expect(go('area', 1, 'ha', 'dunam')).toBe(10); expect(go('length', 1, 'mi', 'km')).toBeCloseTo(1.609344, 12)
  })
  it('round-trips', () => { for (const list of Object.values(UNITS)) for (const a of list) for (const b of list) expect(convert(convert(7.3, a, b), b, a)).toBeCloseTo(7.3, 9) })
})
