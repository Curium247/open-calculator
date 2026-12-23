import { describe, expect, it } from 'vitest'
import { walk } from '@/engine/ast'
import { changeOperator, fillSlots, hiddenOperator, operatorAt, setNumber, setText, signedValue } from '@/engine/edit'
import { toLatex } from '@/engine/latex'
import { parse } from '@/engine/parser'
import { run, val } from './helpers'

const at = (src: string, tok: string, nth = 0) => { let i = -1; for (let k = 0; k <= nth; k++) i = src.indexOf(tok, i + 1); return { start: i, end: i + tok.length } }

describe('editing numbers in place', () => {
  it.each([
    ['x - 3', '3', 1, 'x + 1'], ['x + 3', '3', -2, 'x - 2'], ['x - 3', '3', -7, 'x - 7'], ['-3', '3', 4, '4'], ['3x', '3', -2, '-2x'], ['2*3', '3', -4, '2*(-4)'], ['2^3', '3', -1, '2^(-1)'], ['3^2', '3', -5, '(-5)^2'],
    ['y = 3x', '3', -1, 'y = -1x'], ['(3, 4)', '3', -2, '(-2, 4)'],
  ])('%s: %s ← %d gives %s', (src, tok, v, want) => {
    const e = setNumber(src, at(src, tok), v)
    expect(e.src).toBe(want)
    expect(e.src.slice(e.span.start, e.span.end)).toBe(String(Math.abs(v)))
    expect(Math.abs(signedValue(e.src, e.span))).toBe(Math.abs(v))
  })
  it('survives a scrub through zero and back', () => {
    let e = { src: 'x^2 - 2x + 1', span: at('x^2 - 2x + 1', '2', 1) }
    for (const v of [-1, 0, 1, 2, 1, 0, -1, -2]) e = setNumber(e.src, e.span, v)
    expect(e.src).toBe('x^2 - 2x + 1')
  })
  it('keeps decimals as written', () => expect(setNumber('0.25', at('0.25', '0.25'), 0.5, 0.01).src).toBe('0.50'))
})
describe('substituting text', () => {
  it.each([['2x', '2', 'a', 'a*x'], ['3 + 4', '4', 'a+1', '3 + (a+1)'], ['3(4)', '3', 'a', 'a*(4)'], ['5', '5', 'a+b', 'a+b'], ['ax', 'a', '7', '7x'], ['2e', '2', '3', '3*e'], ['2x', '2', 'a', 'a*x']])('%s: %s ← %s', (src, tok, raw, want) => expect(setText(src, at(src, tok), raw).src).toBe(want))
  it('fills every copy of a blank', () => { const s = '{a}*x^2 + {a}'; const p = parse(s); expect(fillSlots(s, p.node!, 'a', { start: 0, end: 3 }, '4')).toBe('4*x^2 + 4') })
})
describe('swapping operators keeps the grouping', () => {
  it.each([
    ['2+3*4', '*', '+', 14, '2+(3+4)', 9], ['10-4', '-', '+', 6, '10+4', 14], ['(1+2)*3', '*', '/', 9, '(1+2)/3', 1], ['2*3+1', '+', '*', 7, '(2*3)*1', 6],
  ])('%s: %s → %s', (src, from, to, before, _shape, after) => {
    const n = parse(src).node!
    expect(val(src)).toBe(before)
    expect(val(changeOperator(src, n, operatorAt(n, at(src, from).start)!, to))).toBe(after)
  })
  it('reaches the invisible operator of a fraction or power', () => {
    expect(hiddenOperator(parse('3/4 + 5').node!, 2)?.op).toBe('/')
    expect(hiddenOperator(parse('x^2').node!, 2)?.op).toBe('^')
  })
  it('only ever combines the same two operands', () => {
    const f: Record<string, (a: number, b: number) => number> = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b }
    for (const src of ['2+3*4-5', '8/2/2', '9-4-3', '(2+3)*(4-1)', '-2*3+4', '2*3/4*5']) {
      const root = parse(src).node!
      walk(root, (n) => {
        if (n.type !== 'bin' || n.implicit) return
        for (const to of ['+', '-', '*', '/']) {
          const out = changeOperator(src, root, n, to)
          // Evaluate the original tree with just this operator replaced.
          const go = (m: typeof root): number => m.type === 'num' ? Number(src.slice(m.span.start, m.span.end)) : m.type === 'neg' ? -go(m.arg) : m.type === 'paren' ? go(m.arg) : m.type === 'bin' ? f[m === n ? to : m.op](go(m.l), go(m.r)) : NaN
          expect(val(out), `${src} ${n.op}→${to}: ${out}`).toBeCloseTo(go(root), 9)
        }
      })
    }
  })
})
describe('every number and name is clickable', () => {
  it.each(['3/4+sqrt(50)', '2x^2-3x+1=0', 'log(2,8)', 'int(3x^2,x,0,5)', 'nCr(5,2)', '|x-4|', 'sum(k^2,k,1,9)', '[1,2;3,4]', 'root(3,27)', 'piecewise(x<0,1,2)', '-7!', 'a_1+20%'])('%s', (src) => {
    const p = parse(src, new Set(['a_1']))
    const tags = toLatex(p.node!, true)
    walk(p.node!, (n) => { if (n.type === 'num' || n.type === 'var') expect(tags, `${n.type} at ${n.span.start}`).toContain(`s=${n.span.start},e=${n.span.end}`) })
  })
  it('a history edit re-evaluates', () => expect(run(setNumber('2*21', at('2*21', '21'), 30).src).outcome).toMatchObject({ value: 60 }))
})
