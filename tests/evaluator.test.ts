import { describe, expect, it } from 'vitest'
import { parse } from '@/engine/parser'
import { compile } from '@/engine/compile'
import { emptyEnv } from '@/engine/evaluate'
import { deg, grad, rad, run, val } from './helpers'

const table = (rows: [string, number][], env = deg) => it.each(rows)('%s = %d', (src, want) => expect(val(src, env)).toBeCloseTo(want, 9))

describe('arithmetic and precedence', () => {
  table([
    ['2+3*4', 14], ['(2+3)*4', 20], ['10-4-3', 3], ['100/10/5', 2], ['2^3^2', 512], ['-3^2', -9], ['(-3)^2', 9], ['2^-1', 0.5], ['-2^-2', -0.25],
    ['7 mod 3', 1], ['-7 mod 3', 2], ['5!', 120], ['3!!', 720], ['2*3!', 12], ['1.5e3 + 2', 1502], ['2*10^-3', 0.002], ['|3-8|', 5], ['0.1+0.2', 0.3],
    ['200 + 10%', 220], ['200 - 10%', 180], ['50%', 0.5], ['200*10%', 20], ['8/2*4', 16], ['(-8)^(1/3)', -2], ['root(27, 3)', 3], ['cbrt(-8)', -2],
  ])
})
describe('implicit multiplication', () => {
  table([['2(3+4)', 14], ['(1+2)(3+4)', 21], ['2π', 2 * Math.PI], ['3sqrt(4)', 6], ['2^2(3)', 12], ['1/2(4)', 2]])
  it('reads 2x and ab against known names', () => {
    const env = emptyEnv({ vars: { x: 5, a: 2, b: 3 } })
    expect(val('2x', env)).toBe(10); expect(val('ab', env)).toBe(6); expect(val('3x^2', env)).toBe(75); expect(val('-x^2', env)).toBe(-25)
  })
  it('flags the ambiguous 1/2x reading', () => expect(run('1/2(4)').diagnostics.map((d) => d.code)).toContain('SLASH_IMPLICIT'))
})
describe('trigonometry in every angle unit', () => {
  table([['sin(30)', 0.5], ['cos(60)', 0.5], ['tan(45)', 1], ['asin(1)', 90], ['atan(1)', 45], ['sin(180)', 0], ['sec(60)', 2], ['csc(30)', 2], ['cot(45)', 1], ['sin(30°)', 0.5]])
  table([['sin(π/6)', 0.5], ['cos(π)', -1], ['tan(π/4)', 1], ['acos(0)', Math.PI / 2], ['sin(π)', 0]], rad)
  table([['sin(100)', 1], ['cos(200)', -1], ['atan(1)', 50]], grad)
  table([['sinh(1)', Math.sinh(1)], ['asinh(sinh(2))', 2], ['tanh(0)', 0], ['acosh(cosh(3))', 3]])
  it('is undefined at the poles', () => { expect(run('tan(90)').outcome.kind).toBe('error'); expect(run('tan(π/2)', rad).outcome.kind).toBe('error') })
})
describe('logarithms and exponentials', () => {
  table([['ln(e)', 1], ['ln(e^3)', 3], ['log(1000)', 3], ['log(8, 2)', 3], ['log_2(32)', 5], ['e^0', 1], ['10^3', 1000], ['exp(1)', Math.E]])
})
describe('combinatorics', () => {
  table([['nCr(5,2)', 10], ['nPr(5,2)', 20], ['nCr(52,5)', 2598960], ['nCr(10,0)', 1], ['0!', 1], ['gcd(12, 18)', 6], ['lcm(4, 6)', 12]])
})
describe('calculus', () => {
  table([['deriv(x^3, x, 2)', 12], ['int(x^2, x, 0, 3)', 9], ['int(sin(x), x, 0, π)', 2], ['sum(k, k, 1, 100)', 5050], ['prod(k, k, 1, 5)', 120], ['lim(sin(x)/x, x, 0)', 1], ['deriv(sin(x), x, 0)', 1], ['int(e^(-x^2), x, -∞, ∞)', Math.sqrt(Math.PI)]], rad)
})
describe('matrices and complex numbers', () => {
  const of = (s: string, env = deg) => { const o = run(s, env).outcome; return o.kind === 'value' ? o.value : o.kind }
  it('multiplies, inverts and finds determinants', () => {
    expect(of('[1,2;3,4]*[0,1;1,0]')).toEqual({ rows: [[2, 1], [4, 3]] })
    expect(of('det([2,1,0;1,3,1;0,1,1])')).toBeCloseTo(3, 10)
    const inv = of('inv([2,1;1,1])') as { rows: number[][] }
    ;[[1, -1], [-1, 2]].forEach((r, i) => r.forEach((v, j) => expect(inv.rows[i][j]).toBeCloseTo(v, 10)))
  })
  it('works in complex mode only when asked', () => {
    const cx = emptyEnv({ complex: true })
    expect(of('(1+2i)*(3-i)', cx)).toEqual({ re: 5, im: 5 })
    expect(of('sqrt(-4)', cx)).toMatchObject({ im: 2 })
    expect(of('sqrt(-4)')).toBe('error')
  })
})
describe('compiled plots agree with the evaluator', () => {
  it.each(['x^2-3x+1', 'sin(x)/x', 'sqrt(x+9)', 'ln(x+5)', '|x|-2', 'x^(1/3)', 'floor(x)', '2^x', 'piecewise(x<0, -x, x^2)', 'log(x+4, 2)', 'x mod 3', 'int(k, k, 0, x)'])('%s', (src) => {
    const node = parse(src).node!
    const f = compile(node, 'RAD')
    for (const x of [-2.5, -1, 0.3, 1.7, 4]) expect(f({ x })).toBeCloseTo(val(src, emptyEnv({ vars: { x }, angle: 'RAD' })), 9)
  })
})
