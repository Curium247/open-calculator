import { describe, expect, it } from 'vitest'
import { bin, num, walk, type BinNode, type Node } from '@/engine/ast'
import { evaluateLine, hintSteps } from '@/engine/calc'
import { compile } from '@/engine/compile'
import { changeOperator, setNumber, setText } from '@/engine/edit'
import { emptyEnv, evaluate } from '@/engine/evaluate'
import { toLatex } from '@/engine/latex'
import { hasErrors, parse } from '@/engine/parser'
import { print } from '@/engine/print'
import { antiderivative, differentiate } from '@/engine/symbolic'
import { deg, rad } from './helpers'

const vars = { x: 1.37, y: 0.62, z: 2.13 }
const env = { ...rad, vars: { ...rad.vars, ...vars } }
const calc = (n: Node | string): number => {
  const node = typeof n === 'string' ? parse(n).node! : n
  try { return evaluate(node, env) as number } catch { return NaN }
}
const spanOf = (src: string, token: string) => { const start = src.indexOf(token); return { start, end: start + token.length } }
const swap = (src: string, from: string, to: string, nth = 0) => {
  const root = parse(src).node!
  const found: BinNode[] = []
  walk(root, (n) => { if (n.type === 'bin' && n.op === from) found.push(n) })
  const node = found[nth]
  return { out: changeOperator(src, root, node, to), node }
}

describe('editing one token leaves the rest of the meaning alone', () => {
  it.each<[string, string, string, number, string]>([
    ['sin^2(x)', '^', '*', 0, 'sin(x)*2'], ['sin^2(x)', '^', '+', 0, 'sin(x)+2'], ['cos x^xy', '^', '+', 0, 'cos((x+x)*y)'], ['|x|/sin^2(y)', '^', '-', 0, '|x|/(sin(y)-2)'],
  ])('%s: %s becomes %s', (src, from, to, nth, want) => expect(calc(swap(src, from, to, nth).out)).toBeCloseTo(calc(want), 10))

  it.each<[string, string, number, string]>([
    ['7 mod 3', '3', -3, '7 mod (-3)'], ['sin 3', '3', -3, 'sin(-3)'], ['cos 2^2', '2', -3, 'cos((-3)^2)'],
  ])('%s: %s becomes %d', (src, token, to, want) => expect(calc(setNumber(src, spanOf(src, token), to).src)).toBeCloseTo(calc(want), 10))
  it('writes very large numbers so that they read back', () => expect(calc(setNumber('5+1', { start: 0, end: 1 }, 1e21).src)).toBe(1e21))

  it.each<[string, string, string, string]>([
    ['sin y^x', 'y', 'x+1', 'sin((x+1)^x)'], ['log_2(z)', '2', '3', 'log(z,3)'], ['2^3', '3', 'xy', '2^(x*y)'], ['ln 2^2', '2', '-2', 'ln((-2)^2)'],
  ])('%s: %s becomes %s', (src, token, to, want) => expect(calc(setText(src, spanOf(src, token), to).src)).toBeCloseTo(calc(want), 10))
})

describe('random expressions', () => {
  let seed = 5
  const next = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647 }
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(next() * a.length)]
  const make = (d: number): string => {
    if (d <= 0 || next() < 0.15) return pick(['x', 'y', 'z', '2', '3', '0.5', '1.5E3'])
    const a = () => make(d - 1)
    return pick([
      () => `${a()}${pick(['+', '-', '*', '/', ' + '])}${a()}`, () => `${a()}^${a()}`, () => `(${a()})`, () => `-${a()}`, () => `+${a()}`,
      () => `${pick(['sin', 'cos', 'sqrt', 'ln'])}(${a()})`, () => `${pick(['sin', 'cos', '√'])} ${a()}`, () => `sin^2(${a()})`, () => `${a()} mod ${a()}`, () => `log_2(${a()})`, () => `|${a()}|`,
    ])()
  }
  const same = (a: number, b: number) => (Number.isNaN(a) && Number.isNaN(b)) || a === b || Math.abs(a - b) <= 1e-7 * Math.max(Math.abs(a), Math.abs(b), 1e-6)
  const replace = (n: Node, target: Node, by: Node): Node => {
    if (n === target) return by
    const go = (v: unknown): unknown => Array.isArray(v) ? v.map(go) : v && typeof v === 'object' && 'type' in v ? replace(v as Node, target, by) : v
    return Object.fromEntries(Object.entries(n).map(([k, v]) => [k, go(v)])) as unknown as Node
  }
  const samples = Array.from({ length: 1500 }, () => make(3)).map((src) => ({ src, p: parse(src) })).filter(({ p }) => p.node && !hasErrors(p.diagnostics)).map(({ src, p }) => ({ src, root: p.node! }))

  it('print back to the same value', () => {
    for (const { src, root } of samples) expect(same(calc(parse(print(root)).node!), calc(root)), `${src} → ${print(root)}`).toBe(true)
  })
  it('tiny and huge numbers print as numbers, not as e − 7', () => {
    for (const x of [1e-7, 1e21, 2.5e-9]) expect(calc(parse(print(num(x))).node!)).toBe(x)
  })
  it('keep their grouping for every operator swap', () => {
    for (const { src, root } of samples) {
      const nodes: BinNode[] = []
      walk(root, (n) => { if (n.type === 'bin') nodes.push(n) })
      for (const n of nodes) for (const op of ['+', '-', '*', '/', '^'] as const) {
        if (op === n.op) continue
        const out = changeOperator(src, root, n, op)
        expect(same(calc(out), calc(replace(root, n, bin(op, n.l, n.r)))), `${src} [${n.op}→${op}] ${out}`).toBe(true)
      }
    }
  })
})

describe('typeset maths shows the grouping that is calculated', () => {
  const tex = (src: string) => toLatex(parse(src).node!)
  it('keeps 1/sin(x) apart from arcsin', () => expect(tex('sin(x)^(-1)')).not.toContain('\\sin^{-1}'))
  it('brackets scientific notation under a power', () => {
    expect(tex('1.5E3^2')).toMatch(/\\left\(1\.5\\times 10\^\{3\}\\right\)\}\^\{2\}/)
    expect(tex('cos 1.5E3^2')).toMatch(/^\\cos\\mathopen\{\}\\left\(/)
  })
  it('closes a bare function before the next factor', () => expect(tex('(sin x)*y')).toContain('\\right)'))
  it('never stacks two superscripts', () => expect(tex('inv(transpose([1,2;3,4]))')).not.toMatch(/\}\^\{T\}\^/))
})

describe('symbolic calculus', () => {
  const value = (n: Node, x: number, angle: 'RAD' | 'DEG' = 'RAD') => compile(n, angle)({ x })
  it('reads x + 10% as 1.1x', () => expect(value(differentiate(parse('x^2+10%').node!, 'x')!, 3)).toBeCloseTo(6.6, 10))
  it('integrates 1ˣ, and leaves 0ˣ alone', () => {
    expect(value(antiderivative(parse('1^x').node!, 'x')!, 3)).toBe(3)
    expect(antiderivative(parse('0^x').node!, 'x')).toBeNull()
    expect(differentiate(parse('0^x').node!, 'x')).toBeNull()
  })
  it('shows an antiderivative that fits the angle unit', () => {
    const line = evaluateLine('int(sin(x),x,0,180)', deg)
    expect(hintSteps(line, deg)[0].latex).toContain('180')
    const F = antiderivative(parse('sin(x)').node!, 'x', 'DEG')!
    expect(value(F, 180, 'DEG') - value(F, 0, 'DEG')).toBeCloseTo(360 / Math.PI, 9)
  })
})

describe('input nobody meant', () => {
  const long: Record<string, string> = {
    signs: `${'-'.repeat(20000)}1`, powers: `${'2^'.repeat(5000)}2`, functions: `${'sin '.repeat(5000)}x`, roots: `${'√'.repeat(5000)}2`,
    factorials: `3${'!'.repeat(5000)}`, sum: `${'1+'.repeat(5000)}1`, brackets: `${'('.repeat(5000)}1${')'.repeat(5000)}`,
  }
  it.each(Object.keys(long))('%s without end are an ordinary error', (k) => {
    const r = evaluateLine(long[k], deg)
    expect(r.outcome.kind).toBe('error')
    if (r.node) { toLatex(r.node, true); print(r.node) }
  })
  it('a sum of 800 terms still works', () => expect(evaluateLine(`${'1+'.repeat(800)}1`, deg).outcome).toMatchObject({ value: 801 }))
  it.each(['constructor+1', 'toString', 'hasOwnProperty=2', '__proto__', 'valueOf(3)'])('%s is just a name', (src) => {
    for (const e of [deg, emptyEnv({ complex: true })]) {
      const r = evaluateLine(src, e)
      if (r.node) expect(typeof toLatex(r.node, true)).toBe('string')
    }
  })
})
