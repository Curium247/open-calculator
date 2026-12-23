import { describe, expect, it } from 'vitest'
import { ERROR_CODES, FIX_KEYS, WARNING_CODES, type ErrorCode } from '@/engine/errors'
import { emptyEnv } from '@/engine/evaluate'
import { plotWarnings } from '@/engine/sanity'
import { parse } from '@/engine/parser'
import { STEP_KEYS } from '@/engine/steps'
import { en } from '@/i18n/en'
import { he } from '@/i18n/he'
import { describe as tell } from '@/i18n'
import { codes, deg, rad, run } from './helpers'

const HEBREW = /[\u0590-\u05ff]/

describe('classification', () => {
  const cases: [string, ErrorCode][] = [
    ['(3+4', 'UNMATCHED_OPEN'], ['3+4)', 'UNMATCHED_CLOSE'], ['1/0', 'DIV_ZERO'], ['5/(3-3)', 'DIV_ZERO'], ['sqrt(-4)', 'NEG_ROOT'], ['ln(-1)', 'LOG_DOMAIN'], ['log(0)', 'LOG_DOMAIN'], ['log(5, 1)', 'LOG_BASE'],
    ['asin(2)', 'INV_TRIG_DOMAIN'], ['tan(90)', 'TRIG_UNDEFINED'], ['k+1', 'UNDEFINED_VAR'], ['3+', 'TRAILING_OPERATOR'], ['3+*4', 'DOUBLE_OPERATOR'], ['*4', 'MISSING_OPERAND'], ['3.5!', 'FACTORIAL_DOMAIN'],
    ['nCr(2,5)', 'COMB_DOMAIN'], ['sin()', 'MISSING_OPERAND'], ['sin(1, 2)', 'ARG_COUNT'], ['0^0', 'POWER_UNDEFINED'], ['10^400', 'OVERFLOW'], ['π = 3', 'READONLY_CONSTANT'], ['inv([1,2;2,4])', 'MATRIX_SINGULAR'], ['[1,2]*[3,4]', 'MATRIX_DIM'],
    ['3 # 4', 'SYNTAX'], ['{a}+1', 'EMPTY_SLOT'],
  ]
  it.each(cases)('%s → %s', (src, code) => {
    const d = run(src).diagnostics.find((x) => x.severity === 'error')
    expect(d?.code).toBe(code)
    expect(d!.span.start).toBeGreaterThanOrEqual(0)
    expect(d!.span.end).toBeLessThanOrEqual(src.length)
  })
  it('never throws, whatever is typed', () => {
    const bits = ['3', '(', ')', '+', '*', '^', 'x', 'sin', ',', '|', '=', '/', '{', '}', '[', ']', ';', '!', '%', '.', '-', 'int(', '°', '_', '∞']
    let seed = 7
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 6000; i++) {
      const s = Array.from({ length: 1 + Math.floor(next() * 7) }, () => bits[Math.floor(next() * bits.length)]).join('')
      expect(() => run(s), s).not.toThrow()
    }
  })
})

describe('quick fixes repair the expression', () => {
  const apply = (src: string, n = 0, env = deg) => {
    const fixes = run(src, env).diagnostics.flatMap((d) => d.fixes).filter((f) => f.action.type === 'replace')
    const a = fixes[n]?.action
    if (a?.type !== 'replace') throw new Error(`no fix for ${src}`)
    return src.slice(0, a.start) + a.text + src.slice(a.end)
  }
  it.each([['(3+4', '(3+4)'], ['3+4)', '3+4'], ['3+*4', '3*4']])('%s', (src, want) => expect([0, 1].map((i) => { try { return apply(src, i) } catch { return '' } })).toContain(want))
  it.each(['(3+4', 'sqrt((2+7)', '3+4)', '3+', '3+*4', '2*(3+4))'])('%s evaluates after the first fix', (src) => expect(run(apply(src)).outcome.kind).toBe('value'))
  it('offers to define an unknown and to switch on complex numbers', () => {
    expect(run('k+1').diagnostics[0].fixes.map((f) => f.action)).toContainEqual({ type: 'define', name: 'k' })
    expect(run('sqrt(-4)').diagnostics[0].fixes.map((f) => f.action.type)).toContain('complex')
  })
})

describe('sanity warnings', () => {
  it('spots degrees typed in radian mode and the reverse', () => { expect(codes('sin(30)', rad)).toContain('RAD_LOOKS_DEG'); expect(codes('sin(π/6)')).toContain('DEG_LOOKS_RAD') })
  it('questions trig calculus outside radians', () => { expect(codes('deriv(sin(x), x, 1)')).toContain('CALCULUS_IN_DEG'); expect(codes('int(cos(x), x, 0, 1)', rad)).toEqual([]); expect(codes('int(x*sin(30), x, 0, 1)')).toEqual([]) })
  it('stays quiet when all is well', () => { expect(codes('sin(30)')).toEqual([]); expect(codes('sin(π/6)', rad)).toEqual([]); expect(codes('2x', emptyEnv({ vars: { x: 1 } }))).toEqual([]) })
  it('does not block the answer', () => expect(run('sin(30)', rad).outcome.kind).toBe('value'))
  it('checks plots too', () => {
    const w = (s: string, mode: 'DEG' | 'RAD', names: string[] = []) => plotWarnings(parse(s).node!, mode, new Set(names)).map((d) => d.code)
    expect(w('3 + 2', 'RAD')).toEqual(['CONSTANT_PLOT']); expect(w('y = 5', 'RAD')).toEqual([]); expect(w('y = sin(x)', 'DEG')).toEqual(['PLOT_IN_DEG']); expect(w('y = sin(x)', 'RAD')).toEqual([])
  })
})

describe('English and Hebrew', () => {
  it.each([...ERROR_CODES, ...WARNING_CODES])('%s is explained in both', (c) => {
    for (const k of ['title', 'why'] as const) { expect(en.errors[c][k].length).toBeGreaterThan(3); expect(he.errors[c][k]).toMatch(HEBREW) }
  })
  it.each(FIX_KEYS)('fix %s', (k) => { expect(en.fixes[k]).toBeTruthy(); expect(he.fixes[k]).toMatch(HEBREW) })
  it.each(STEP_KEYS.filter((k) => k !== ('derivRule' as string)))('step %s', (k) => { expect(en.steps[k]).toBeTruthy(); expect(he.steps[k]).toMatch(HEBREW) })
  it('uses the same placeholders in both languages', () => {
    const holes = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort()
    const visit = (a: unknown, b: unknown, path: string) => {
      if (typeof a === 'string') expect(holes(b as string), path).toEqual(holes(a))
      else if (a && typeof a === 'object') for (const k of Object.keys(a)) visit((a as never)[k], (b as never)[k], `${path}.${k}`)
    }
    visit(en, he, '')
  })
  it('fills every placeholder', () => {
    for (const s of ['(3+4', 'k+1', '1/0', 'asin(2)', 'π = 3', 'sin()', 'log(5, 1)', 'nCr(2,5)', '3 # 4']) for (const d of run(s).diagnostics) for (const t of [en, he]) { const r = tell(d, t); expect(r.title + r.why, s).not.toMatch(/\{\w+\}/) }
  })
})
