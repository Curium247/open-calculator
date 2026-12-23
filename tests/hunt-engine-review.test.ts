import { describe, expect, it } from 'vitest'
import { evaluateLine } from '@/engine/calc'
import { emptyEnv, type Env } from '@/engine/evaluate'
import { solveFormula } from '@/engine/formulaSolver'
import { deg, rad } from './helpers'

const complex = emptyEnv({ angle: 'RAD', complex: true })
const codes = (src: string, env: Env = rad) => evaluateLine(src, env).diagnostics.map((d) => d.code)
const value = (src: string, env: Env = rad) => {
  const o = evaluateLine(src, env).outcome
  if (o.kind !== 'value') throw new Error(`${src}: ${o.kind}`)
  return o.value as number
}
const roots = (src: string, env: Env = rad) => {
  const o = evaluateLine(src, env).outcome
  if (o.kind !== 'equation') throw new Error(`${src}: ${o.kind} ${o.kind === 'inequality' ? o.latex : ''}`)
  return o.result.scope === 'all' ? 'all' : o.result.solutions.map((s) => s.value as number)
}
const solves = (src: string, want: number[], env: Env = rad) => {
  const got = roots(src, env)
  expect(got, `${src} → ${got}`).toHaveLength(want.length)
  want.forEach((x, i) => expect((got as number[])[i], src).toBeCloseTo(x, 8))
}
const region = (src: string, env: Env = rad) => {
  const o = evaluateLine(src, env).outcome
  return o.kind === 'inequality' ? o.latex : roots(src, env)
}
const PI = Math.PI

describe('sums', () => {
  it.each(['sum(2^k,k,0,1024)', 'sum(k!,k,1,200)', 'sum(e^k,k,1,1000)'])('%s is too large, not 0', (src) => expect(codes(src)).toContain('OVERFLOW'))
  it('overflow does not look like a root', () => {
    solves('sum(2^(k*x),k,1,3)=14', [1])
    solves('sum(k^x,k,1,3)=14', [2])
  })
})

describe('equations with sums, integrals and limits', () => {
  // Each of these ran for minutes, so the time limit is part of the test.
  it.each<[string, number[]]>([
    ['int(cos(t),t,0,x)=0.5', [PI / 6, (5 * PI) / 6]], ['int(1/t,t,1,x)=2', [Math.E ** 2]], ['int(1/t^2,t,1,x)=0.5', [2]],
    ['int(sin(t)/t,t,0,x)=1', [1.0648397255]], ['int(3t^2-2t,t,0,x)=4', [2]], ['int(sqrt(t),t,0,x)=18', [9]],
  ])('%s is solved in good time', (src, want) => solves(src, want), 15_000)
  it.each<[string, number[]]>([
    ['sum((x-k)^2,k,1,3)=2', [2]], ['sum(1/(x+k),k,1,3)=1', [-2.6751308706, -1.5391888728, 1.2143197434]], ['sum(sqrt(x+k),k,1,3)=5', [0.8386011667]],
    ['int((t-x)^2,t,0,1)=1', [-0.4574271078, 1.4574271078]], ['int(sqrt(t+x),t,0,1)=2', [3.5052151417]], ['lim((t^2-x^2)/(t-x),t,x)=6', [3]],
    ['0=(4x-1/2)^2*int(t,t,0,x)', [0, 0.125]],
  ])('%s: the bound letter is not an unknown', (src, want) => solves(src, want), 15_000)
})

describe('roots', () => {
  it.each<[string, number[]]>([
    ['x^4*e^x=0', [0]], ['x^5*e^x=0', [0]], ['x^4*cos(x)=0', [-1.5 * PI, -PI / 2, 0, PI / 2, 1.5 * PI]], ['x^4*sin(x)=0', [-PI, 0, PI]],
    ['x^4*ln(x+2)=0', [-1, 0]], ['x^6*(e^x-3)=0', [0, Math.log(3)]],
  ])('%s keeps the root 0', (src, want) => solves(src, want))
  it.each<[string, number[]]>([
    ['2^x=x^2+1', [0, 1, 4.2574619145]], ['e^x=x^2+1', [0]], ['2^x=1+sqrt(x)', [0, 1]], ['sqrt(x+1)=1+x^2', [0, 0.4533976515]],
    ['sqrt(x^2+1)=1+x', [0]], ['|x|=x^2+x', [-2, 0]], ['e^(x^2)=1+x', [0, 0.7468817423]],
  ])('%s gives numbers, not an interval', (src, want) => solves(src, want))
  it('sin(x)/x = 0 in degrees leaves 0 out', () => solves('sin(x)/x=0', [-360, -180, 180, 360], deg))
  it.each([
    'e^(-x)+cos(x)^2=0', 'e^(-x)+sin(x)^2=0', '2^(-x)+sin(x)^2=0', '(1+1/x)^x=e', 'sqrt(x^2+1)-x=0', 'tanh(x)=1', 'e^x+1=1',
    // Heads for 0 exactly where tan does not exist, and where √ ends and floor jumps.
    'e^x/tan(x)=0', 'cos(x-2/3)*sqrt(1-x)=4floor(x)',
  ])('%s has no root', (src) => solves(src, []))
  it('finds roots right beside the poles of 1/log and 1/tan', () => {
    solves('8=x^5/cbrt(4x-2/3)+log(x+1/2)/ln(3x-sqrt(2))', [0.8098203003, 1.6990882028])
    expect(roots('9sum((x-k)^2,k,1,3)=tan(x/2)/tan(6-x)')).toContainEqual(expect.closeTo(6.0003163634, 8))
  })
  it('sin(x) = tan(x) ends at 2π exactly', () => expect(roots('sin(x)=tan(x)')).toEqual([0, PI, 2 * PI]))
  it('lists a repeating solution over the usual window', () => {
    const got = roots('x mod 3=1') as number[]
    expect(got).toHaveLength(67)
    expect(Math.max(...got.map(Math.abs))).toBeLessThanOrEqual(100)
  })
})

describe('identities', () => {
  it.each(['2^(2x)=4^x', '(e^x)^2=e^(2x)', 'e^x*e^(-x)=1', 'e^x/e^x=1', 'cos(2x)=1-2sin(x)^2', 'sin(π/2-x)=cos(x)', '2^(x+1)=2*2^x', 'sqrt(x^2)=|x|'])('%s holds for every x', (src) => expect(roots(src)).toBe('all'))
  it('leaves out only the points where a side does not exist', () => {
    for (const src of ['tan(x)=sin(x)/cos(x)', 'tan(x)*cos(x)=sin(x)', '1+tan(x)^2=1/cos(x)^2']) {
      expect(region(src)).toMatch(/^0\\le x<\\frac\{\\pi \}\{2\}\\;\\lor\\;\\frac\{\\pi \}\{2\}<x<\\frac\{3\\pi \}\{2\}\\;\\lor\\;\\frac\{3\\pi \}\{2\}<x\\le 2\\pi/)
    }
    for (const src of ['cot(x)=1/tan(x)', 'tan(x)*cot(x)=1']) expect(region(src, deg)).toMatch(/^0<x<90\\;\\lor\\;90<x<180\\;\\lor\\;180<x<270\\;\\lor\\;270<x<360/)
    expect(region('e^ln(x)=x')).toBe('x>0')
    expect(region('log(x^2)=2*log(|x|)')).toBe('x<0\\;\\lor\\;x>0')
    expect(region('sqrt(x-3)^2=x-3')).toBe('x\\ge 3')
  })
})

describe('formulas with whole-number unknowns', () => {
  const n = { min: 1, integer: true }
  const solve = (...a: Parameters<typeof solveFormula>) => solveFormula(...a).solutions.map((s) => s.value)
  it.each<[string, Record<string, string>, string, string, number]>([
    ['C=nCr(n,k)', { k: '6' }, 'C', '13983816', 49], ['S_n=n*(2a_1+(n-1)*d)/2', { a_1: '1', d: '2' }, 'S_n', '16000000', 4000], ['a_n=a_1+(n-1)*d', { a_1: '0', d: '10000' }, 'a_n', '30000000', 3001],
  ])('%s is not fooled by a result that is 1 too large', (eq, given, left, right, want) => {
    expect(solve(eq, 'n', { ...given, [left]: right }, n, deg)).toEqual([want])
    expect(() => solve(eq, 'n', { ...given, [left]: String(Number(right) + 1) }, n, deg)).toThrow('NO_SOLUTION')
  })
  it('does not call P = 0 true for every k', () => {
    expect(() => solve('P = nCr(n, k) p^k (1 - p)^(n - k)', 'k', { P: '1', n: '10', p: '0.5' }, { min: 0, integer: true }, deg)).toThrow('NO_SOLUTION')
    const r = (() => { try { return solveFormula('P = nCr(n, k) p^k (1 - p)^(n - k)', 'k', { P: '0', n: '473', p: '0.84' }, { min: 0, integer: true }, deg).steps.map((s) => s.key) } catch { return [] } })()
    expect(r).not.toContain('identity')
  })
})

describe('integrals', () => {
  it.each<[string, number]>([
    ['int(1/(x-1)^(1/3),x,1,2)', 1.5], ['int(1/cbrt(x-2),x,2,3)', 1.5], ['int(ln(x+6)^2,x,-6,-3)', 3.02917315043], ['int(floor(x),x,0,1000)', 499500],
    ['int(int(e^(-x^2-y^2),x,-∞,∞),y,-∞,∞)', PI], ['int(sin(x)/x*1/(x^2+4),x,-∞,∞)', (PI / 4) * (1 - Math.exp(-2))], ['int(e^(-x^2)*e^(x/2),x,0,∞)', 1.20406545045],
    ['int(int(1/cbrt(x-1)*ln(y-0.5),x,0,1),y,1,2)', 0.0678431213], ['int(int(1/cbrt(1/2-x)*cos(y/2),x,0,1),y,1,2)', 0],
  ])('%s converges', (src, want) => expect(value(src)).toBeCloseTo(want, 7), 15_000)
  it.each(['int(1/x,x,1,∞)', 'int(1/x,x,0,1)', 'int(cos(x)+x,x,0,∞)', 'int(1/x,x,-1,2)'])('%s does not', (src) => expect(codes(src)).toContain('NO_CONVERGE'))
})

describe('small things', () => {
  it.each(['sinh(π*i)', 'tanh(π*i)', 'cosh(π*i/2)'])('%s is 0', (src) => expect(value(src, complex)).toBe(0))
  it('0.9 mod a huge negative number is not 0', () => expect(value('0.9 mod (-1.2*10^28)')).toBeCloseTo(-1.2e28, -13))
})
