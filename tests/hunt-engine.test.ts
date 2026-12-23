import { describe, expect, it } from 'vitest'
import { evaluateLine } from '@/engine/calc'
import { emptyEnv, type Env, type Value } from '@/engine/evaluate'
import { formatNumber } from '@/engine/format'
import { nCr } from '@/engine/numeric'
import { show } from '@/engine/present'
import { codes, deg, exact, rad, run, val } from './helpers'

const complex = emptyEnv({ angle: 'DEG', complex: true })
const value = (src: string, env: Env = deg): Value => {
  const o = run(src, env).outcome
  if (o.kind !== 'value') throw new Error(`${src} gave ${o.kind}`)
  return o.value
}
const holds = (src: string, env: Env = deg) => {
  const o = run(src, env).outcome
  return o.kind === 'truth' ? o.holds : o.kind
}

describe('arithmetic that rounding used to spoil', () => {
  it.each([
    ['1/(0.1+0.2-0.3)', 'DIV_ZERO'], ['1/(sqrt(2)^2-2)', 'DIV_ZERO'], ['ln(0.1+0.2-0.3)', 'LOG_DOMAIN'],
    ['1/0=1', 'DIV_ZERO'], ['1^∞', 'NOT_A_NUMBER'], ['gcd(0.3,0.2)', 'NOT_A_NUMBER'], ['prod(k,k,1,200)', 'OVERFLOW'],
  ])('%s is reported as %s', (src, code) => expect(codes(src)).toContain(code))

  it.each([
    ['0.1+0.2-0.3', 0], ['0.3 mod 0.1', 0], ['10^20 mod 7', 2], ['floor((0.1+0.7)*10)', 8], ['round(-2.5)', -3],
    ['round(1.005,2)', 1.01], ['sin(3600000000030)', 0.5], ['lcm(300000000,330000001)', 99000000300000000],
    ['(0.29*100)!', 8.841761993739702e30],
  ])('%s = %d', (src, want) => expect(val(src)).toBe(want))

  it('reduces huge radian angles properly', () => {
    expect(val('sin(10^16)', rad)).toBeCloseTo(0.7796880066069787, 10)
    expect(val('sin(10^22)', rad)).toBeCloseTo(-0.8522008497671888, 10)
  })
  it('keeps very small sums', () => expect(val('sum(1.6*10^-19,k,1,5)')).toBeCloseTo(8e-19, 30))

  it.each([
    ['0.1+0.2!=0.3', false], ['0.1+0.2>0.3', false], ['0.1+0.2<=0.3', true], ['sqrt(2)*sqrt(2)<=2', true],
    ['10^10=10^10+1', false], ['1=1.0000000001', false], ['[1,2]=[1,2]', true],
  ])('%s is %s', (src, want) => expect(holds(src)).toBe(want))
})

describe('counting and statistics at size', () => {
  it('nCr stays finite when its value does, and never crawls', () => {
    expect(nCr(1029, 514) / 1.4298206864989018e308).toBeCloseTo(1, 9)
    const t = performance.now()
    expect(codes('nCr(1000000000,500000000)')).toContain('OVERFLOW')
    expect(codes('nPr(1000000000,1000000000)')).toContain('OVERFLOW')
    expect(val('binomcdf(100000,0.5,50000)')).toBeCloseTo(0.501261563107, 9)
    expect(codes('nCr(10^12,3*10^11)')).toContain('OVERFLOW')
    expect(codes('nPr(10^12,10^11)')).toContain('OVERFLOW')
    expect(val('binompdf(10^12,0.5,3*10^11)')).toBe(0)
    // Near the middle of a large sample the normal curve is an independent check.
    expect(val('binompdf(10^10,0.5,5*10^9)') * Math.sqrt(2 * Math.PI * 2.5e9)).toBeCloseTo(1, 9)
    expect(performance.now() - t).toBeLessThan(700)
  })
  it('normcdf keeps its digits in the far tail', () => expect(val('normcdf(8,9)') / 6.219831985865e-16).toBeCloseTo(1, 9))
})

describe('names and warnings', () => {
  it.each(['i=4', 'Ans=4'])('%s is refused like any constant', (src) => expect(codes(src)).toContain('READONLY_CONSTANT'))
  it('warns about limits of trig functions in degrees', () => {
    expect(codes('lim(sin(x)/x,x,0)')).toContain('CALCULUS_IN_DEG')
    expect(codes('lim(sin(x)/x,x,0)', rad)).not.toContain('CALCULUS_IN_DEG')
  })
  it('inverts a matrix of small numbers', () => {
    expect(value('inv([0.0000001,0;0,0.0000001])')).toEqual({ rows: [[expect.closeTo(1e7, 3), 0], [0, expect.closeTo(1e7, 3)]] })
    expect(codes('inv([1,2;2,4])')).toContain('MATRIX_SINGULAR')
    expect(codes('inv([0.1,0.2;0.3,0.6])')).toContain('MATRIX_SINGULAR')
  })
})

describe('derivatives', () => {
  it.each(['deriv(|x|,x,0)', 'deriv(1/x,x,0)', 'deriv(floor(x),x,1)', 'deriv(x^(1/3),x,0)', 'deriv(x^2/x,x,0)', 'deriv(ln(x),x,-2)'])('%s does not exist', (src) => {
    expect(run(src, rad).outcome.kind).toBe('error')
  })
  it('treats x + 10% as 1.1x', () => expect(val('deriv(x+10%,x,1)', rad)).toBeCloseTo(1.1, 10))
  it('leaves powers of 0 and of negative numbers alone', () => {
    // ln(0) and ln(−2) must not turn up in the worked rule.
    expect(run('int(1^x,x,0,3)', rad).outcome).toMatchObject({ kind: 'value', value: 3 })
  })
})

describe('integrals', () => {
  it.each([
    ['int(1/x,x,1,∞)'], ['int(1,x,0,∞)'], ['int(x,x,-∞,∞)'], ['int(1/x^1.001,x,1,∞)'],
  ])('%s diverges, or cannot be settled', (src) => expect(codes(src, rad)).toContain('NO_CONVERGE'))
  it.each([
    ['int(e^(-x^2),x,-10000,10000)', Math.sqrt(Math.PI)], ['int(e^(-(x-50)^2),x,-∞,∞)', Math.sqrt(Math.PI)],
    ['int(|x|,x,-1,2)', 2.5], ['int(ln(x),x,0,1)', -1], ['int(max(x,1),x,0,3)', 5],
  ])('%s', (src, want) => expect(Math.abs(val(src, rad) - want)).toBeLessThan(1e-13))
  it('keeps tiny areas', () => expect(val('int(x^2,x,0,10^-7)', rad) / 3.3333333333e-22).toBeCloseTo(1, 8))
})

describe('limits', () => {
  it.each([
    ['lim(ln(x),x,∞)', Infinity], ['lim(sqrt(x),x,∞)', Infinity], ['lim(e^x,x,∞)', Infinity], ['lim(ln(|x|),x,0)', -Infinity],
    ['lim(1/sqrt(|x|),x,0)', Infinity], ['lim(x*sin(1/x),x,0)', 0], ['lim(x*ln(x),x,0)', 0], ['lim(sqrt(x),x,0)', 0], ['lim(1/sqrt(x),x,∞)', 0],
  ])('%s = %d', (src, want) => expect(val(src, rad)).toBe(want))
  it('reaches e to ten digits', () => expect(val('lim((1+1/x)^x,x,∞)', rad)).toBeCloseTo(Math.E, 9))
  it.each(['lim(sin(π*x),x,∞)', 'lim(cos(1/x),x,0)'])('%s does not exist', (src) => expect(codes(src, rad)).toContain('NO_CONVERGE'))
})

describe('complex mode', () => {
  it('log uses its base', () => {
    const z = value('log(2i,2)', complex) as { re: number; im: number }
    expect(z.re).toBeCloseTo(1, 12)
    expect(z.im).toBeCloseTo(Math.PI / 2 / Math.LN2, 12)
  })
  it.each([
    ['i^2=-1', true],
  ])('%s', (src, want) => expect(holds(src, complex)).toBe(want))
  it('adds a percentage of the number', () => expect(value('(2+2i)+10%', complex)).toEqual({ re: 2.2, im: 2.2 }))
  it('keeps very small numbers', () => {
    expect(value('10^-20*i', complex)).toEqual({ re: 0, im: 1e-20 })
    expect(show({ re: 0, im: 1e-20 }, null, { digits: 10, exact: true }).plain).toBe('1E-20i')
  })
  it('refuses 0^i', () => expect(codes('0^i', complex)).toContain('POWER_UNDEFINED'))
  it.each(['arcsec(0.5)', 'arccsc(0.2)'])('the "use complex numbers" fix works for %s', (src) => {
    const line = run(src)
    expect(line.diagnostics[0].fixes.map((f) => f.action.type)).toContain('complex')
    expect(run(src, complex).outcome.kind).toBe('value')
  })
  it('arcsec(0.5) is arccos(2)', () => expect(value('arcsec(0.5)', complex)).toEqual(value('arccos(2)', complex)))
})

describe('numbers as shown', () => {
  it('never drops digits before the decimal point', () => {
    expect(formatNumber(152414703552)).toBe('152414703552')
    expect(formatNumber(12345678901.5)).toMatch(/^1234567890[12]/)
  })
  it('exact and decimal forms agree', () => {
    for (const src of ['0.3 mod 0.1', 'floor((0.1+0.7)*10)', 'round(1.005,2)', '0.1+0.2-0.3']) {
      const o = evaluateLine(src, deg).outcome
      if (o.kind !== 'value' || typeof o.value !== 'number') throw new Error(src)
      expect(exact(src) === null ? o.value : val(exact(src)!), src).toBeCloseTo(o.value, 14)
    }
  })
})
