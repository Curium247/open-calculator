import { describe, expect, it } from 'vitest'
import { emptyEnv } from '@/engine/evaluate'
import { PI_EXACT, rational } from '@/engine/exact'
import { exact, rad, run, val } from './helpers'
import { evaluateLine } from '@/engine/calc'
import { show } from '@/engine/present'

describe('exact values', () => {
  it.each([
    ['1/2+1/3', '5/6'], ['0.75', '3/4'], ['2/4', '1/2'], ['-6/4', '-3/2'], ['sqrt(50)', '5√2'], ['sqrt(8)+sqrt(2)', '3√2'], ['sqrt(2)*sqrt(6)', '2√3'], ['1/sqrt(2)', '√2/2'],
    ['sqrt(1/4)', '1/2'], ['sin(60)', '√3/2'], ['cos(45)', '√2/2'], ['tan(30)', '√3/3'], ['sin(15)', '(√6-√2)/4'], ['sqrt(3)^2', '3'], ['(1+sqrt(2))^2', '3+2√2'], ['0.1+0.2', '3/10'],
    ['1/(sqrt(3)-1)', '(1+√3)/2'], ['(2/3)^3', '8/27'], ['2^-3', '1/8'],
  ])('%s → %s', (src, want) => expect(exact(src)).toBe(want))
  it('keeps π and e symbolic', () => {
    expect(exact('π/4+π/4')).toBe('π/2'); expect(exact('asin(1/2)', rad)).toBe('π/6'); expect(exact('acos(-1)', rad)).toBe('π'); expect(exact('2e+e')).toBe('3e')
  })
  it('gives up rather than guess', () => { expect(exact('sin(37)')).toBeNull(); expect(exact('ln(2)')).toBeNull(); expect(exact('π^π')).toBeNull() })
  it('always agrees with the decimal value', () => {
    for (const s of ['3/4+sqrt(50)', '(1+sqrt(5))/2', 'sin(75)', 'sqrt(2)+sqrt(3)', '(2+sqrt(3))/(1-sqrt(3))', 'π/3+1/2']) {
      const o = run(s).outcome
      if (o.kind !== 'value') throw new Error(s)
      const shown = show(o.value, o.exact, { digits: 10, exact: true })
      expect(val(shown.plain.replace(/√(\d+)/g, 'sqrt($1)')), s).toBeCloseTo(val(s), 9)
    }
  })
  it('flows through variables', () => {
    const env = emptyEnv({ vars: { a: 1 / 3, r: Math.PI }, exact: { a: rational(1, 3), r: PI_EXACT } })
    expect(exact('a*3 + a', env)).toBe('4/3')
    expect(exact('2r', env)).toBe('2π')
  })
  it('solves quadratics in radicals', () => {
    const o = evaluateLine('x^2 - 2x - 1 = 0', emptyEnv()).outcome
    expect(o.kind === 'equation' && o.result.solutions.map((s) => show(s.value, s.exact, { digits: 8, exact: true }).plain)).toEqual(['1-√2', '1+√2'])
  })
})
