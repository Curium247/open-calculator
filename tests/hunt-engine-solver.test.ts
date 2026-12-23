import { describe, expect, it } from 'vitest'
import { hintSteps } from '@/engine/calc'
import { emptyEnv, type Env } from '@/engine/evaluate'
import { solveFormula } from '@/engine/formulaSolver'
import { parse } from '@/engine/parser'
import { solveSystem } from '@/engine/solver'
import type { RelNode } from '@/engine/ast'
import { codes, deg, rad, run } from './helpers'

const complex = emptyEnv({ angle: 'DEG', complex: true })
function solve(src: string, env: Env = deg) {
  const o = run(src, env).outcome
  if (o.kind !== 'equation') throw new Error(`${src} gave ${o.kind}`)
  return o.result
}
const roots = (src: string, env: Env = deg) => solve(src, env).solutions.map((s) => s.value)
const region = (src: string, env: Env = deg) => {
  const o = run(src, env).outcome
  return o.kind === 'inequality' ? o.latex : o.kind
}

describe('equations: no root is lost', () => {
  it.each<[string, number[], Env?]>([
    ['1000/x=2', [500]], ['1/x=0.005', [200]], ['ln(x)=5', [Math.exp(5)]], ['log(x)=3', [1000]], ['sqrt(x)=15', [225]], ['|x-3|=200', [-197, 203]],
    ['(x-20)(x-21)(x-22)=0', [20, 21, 22]], ['x^3-63x^2+1322x-9240=0', [20, 21, 22]], ['x^4-250x^2+13689=0', [-13, -9, 9, 13]],
    ['ln(x)=-50', [Math.exp(-50)]], ['x+10%=11', [10]], ['x-20%=80', [100]],
    ['sqrt(x-1/3)=0', [1 / 3]], ['(x-1/3)^4=0', [1 / 3]], ['(x+1)^500=0', [-1]],
    ['x^2-1000000000x+1=0', [1e-9, 1e9]], ['(x-1)^3*(x-1.001)=0', [1, 1.001]],
    ['tan(x+0.3)=1000', [Math.atan(1000) - 0.3, Math.atan(1000) - 0.3 + Math.PI], rad],
    ['cbrt(3x-3)+e^(3x-4)=(-x-0.5)^2/(x+4)-e^(0.5x-3)', [1]],
  ])('%s', (src, want, env) => {
    const got = roots(src, env) as number[]
    expect(got).toHaveLength(want.length)
    got.forEach((x, i) => expect(Math.abs(x - want[i])).toBeLessThanOrEqual(1e-9 * Math.max(Math.abs(want[i]), 1e-30) + (want[i] ? 0 : 1e-12)))
  })
  it('finds a root hidden beside a pole', () => {
    expect((roots('sqrt(2)/(2x-4/7)-2^x=(-x-4)^2/x') as number[]).some((x) => Math.abs(x - 0.2968634925) < 1e-8)).toBe(true)
  })
})

describe('equations: no false root', () => {
  it.each<[string, Env?]>([['sin(x)/x=1', rad], ['e^x=0'], ['e^x+1=1'], ['x/(x-3)=3/(x-3)'], ['(x^2-1)/(x-1)=2'], ['(x^2-4)/(x-2)=4'], ['1/(1/x)=0'], ['1/x=0']])('%s has none', (src, env) => {
    expect(roots(src, env)).toEqual([])
  })
  it('drops only the excluded root, and says so', () => {
    expect(roots('(x^2-1)/(x-1)=0')).toEqual([-1])
    expect(hintSteps(run('(x^2-1)/(x-1)=0'), deg).map((s) => s.key)).toContain('rejected')
  })
  it('does not claim a searched equation can never be true', () => {
    const keys = hintSteps(run('x*e^x=-5', rad), rad).map((s) => s.key)
    expect(keys).toContain('intervals')
    expect(keys).not.toContain('noSolution')
  })
  it('reports division by zero in an equation', () => expect(codes('x/0=1')).toContain('DIV_ZERO'))
})

describe('equations true on whole intervals', () => {
  it.each([
    ['|x|=x', 'x\\ge 0'], ['sqrt(x^2)=x', 'x\\ge 0'], ['ln(x^2)=2ln(x)', 'x>0'], ['|x-1|+|x+1|=2', '-1\\le x\\le 1'],
    ['floor(x)=1000', '1000\\le x<1001'], ['x/x=1', 'x<0\\;\\lor\\;x>0'],
  ])('%s', (src, want) => expect(region(src)).toBe(want))
  it.each(['sin(x)^2+cos(x)^2=1', 'sqrt(x^2)=|x|'])('%s is an identity', (src) => expect(solve(src).scope).toBe('all'))
})

describe('complex equations', () => {
  it('has complex coefficients', () => {
    expect(roots('x+i=3', complex)).toEqual([{ re: 3, im: -1 }])
    expect(roots('2x=4i', complex)).toEqual([{ re: 0, im: 2 }])
    expect(roots('x^2=i', complex)).toHaveLength(2)
  })
  it('finds every root of xⁿ = 1', () => {
    for (const n of [3, 4, 5, 8]) {
      const zs = roots(`x^${n}=1`, complex).map((z) => (typeof z === 'number' ? { re: z, im: 0 } : z as { re: number; im: number }))
      expect(zs).toHaveLength(n)
      for (const z of zs) {
        expect(Math.hypot(z.re, z.im)).toBeCloseTo(1, 10)
        const turns = (Math.atan2(z.im, z.re) * n) / (2 * Math.PI)
        expect(turns).toBeCloseTo(Math.round(turns), 9)
      }
    }
  })
})

describe('polynomials with known roots', () => {
  let seed = 11
  const next = (a: number, b: number) => { seed = (seed * 48271) % 2147483647; return a + (seed % (b - a + 1)) }
  it('are solved exactly, repeated roots included', () => {
    for (let i = 0; i < 150; i++) {
      const factors = Array.from({ length: next(3, 6) }, () => [next(-9, 9), next(1, 7)])
      const src = `${factors.map(([p, q]) => `(${q}x-(${p}))`).join('*')}=0`
      const want = [...new Set(factors.map(([p, q]) => p / q))].sort((a, b) => a - b)
      const s = solve(src).solutions
      expect(s.map((r) => r.exact && (r.value as number)), src).toEqual(want.map((w) => expect.closeTo(w, 12)))
    }
  })
})

describe('systems', () => {
  const system = (names: string[], ...eqs: string[]) => solveSystem(eqs.map((e) => parse(e).node as RelNode), names, rad)
  const xyz = ['x', 'y', 'z']
  it.each<[string[], string[]]>([
    [xyz, ['x+y+z=1', 'x+y+z=2', 'x+y+z=3']], [xyz, ['x+y+z=1', '2x+2y+2z=2', 'x+y+z=5']], [['x', 'y'], ['0x+0y=5', '0x+0y=5']],
  ])('%s: contradicting parallel equations have no solution', (names, eqs) => expect(system(names, ...eqs).status).toBe('none'))
  it('still calls dependent equations infinite', () => {
    expect(system(xyz, 'x+y+z=1', '2x+2y+2z=2', '3x+3y+3z=3').status).toBe('infinite')
    expect(system(xyz, 'x+y=1', 'y+z=1', 'x+2y+z=2').status).toBe('infinite')
    expect(system(['x', 'y'], '0.1x+0.2y=0.3', '0.2x+0.4y=0.6').status).toBe('infinite')
  })
  it.each([['abs(x)+y=5', 'y=1'], ['x^3-3x^2+3x+y=3', 'y=1'], ['sin(2π*x)+x+y=1', 'x-y=0']])('%s is not taken for a straight line', (a, b) => {
    expect(() => system(['x', 'y'], a, b)).toThrow()
  })
})

describe('formulas', () => {
  const values = (...args: Parameters<typeof solveFormula>) => solveFormula(...args).solutions.map((s) => s.value)
  it('undoes even powers with both signs, however the power is written', () => {
    expect(values('x^(-2)=a', 'x', { a: '4' }, {}, deg)).toEqual([-0.5, 0.5])
    expect(values('a_n = a_1 q^(n - 1)', 'q', { a_n: '12', a_1: '3', n: '3' }, {}, deg)).toEqual([-2, 2])
    expect(values('a_n = a_1 q^(n - 1)', 'q', { a_n: '24', a_1: '3', n: '4' }, {}, deg)).toEqual([2])
  })
  it('finds a term number when the ratio is negative', () => {
    const n = { min: 1, integer: true }
    expect(values('a_n = a_1 q^(n - 1)', 'n', { a_n: '-96', a_1: '3', q: '-2' }, n, deg)).toEqual([6])
    expect(values('S_n = a_1 (q^n - 1)/(q - 1)', 'n', { S_n: '-3282', a_1: '-6', q: '-3' }, n, deg)).toEqual([7])
  })
  it.each<[string, string, Record<string, string>, object]>([
    ['S_n = a_1 (q^n - 1)/(q - 1)', 'q', { S_n: '5.3', a_1: '5.3', n: '1' }, {}],
    ['S_n = n (2a_1 + (n - 1)d)/2', 'n', { S_n: '0', a_1: '0', d: '0' }, { min: 1, integer: true }],
  ])('%s: says so when every %s fits', (eq, unknown, given, domain) => {
    const r = solveFormula(eq, unknown, given, domain, deg)
    expect(r.solutions).toEqual([])
    expect(r.steps.map((s) => s.key)).toContain('identity')
  })
  it('does not accept or merge wrong answers just because the numbers are small', () => {
    expect(values('x^2=a', 'x', { a: '10^(-22)' }, {}, deg)).toHaveLength(2)
    // √x is never negative, however slightly.
    expect(() => solveFormula('sqrt(x)=a', 'x', { a: '-10^(-9)' }, {}, deg)).toThrow('NO_SOLUTION')
  })
})
