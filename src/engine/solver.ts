import { bin, walk, type Node, type RelNode, type RelOp } from './ast'
import { compile, type Scope } from './compile'
import { CalcError } from './errors'
import { evalExact, evaluate, type Complex, type Env, type Value } from './evaluate'
import * as X from './exact'
import type { Exact } from './exact'
import { nameLatex, toLatex } from './latex'
import { findRoots, snap } from './numeric'
import { show } from './present'
import type { Step } from './steps'

export interface Solution { value: number | Complex; exact: Exact | null }
export interface EquationResult {
  unknown: string
  solutions: Solution[]
  steps: Step[]
  /** 'all': true for every x. 'none': no solution. 'interval': numeric search over a finite window. */
  scope: 'all' | 'none' | 'exact' | 'interval'
  window?: [number, number]
  discriminant?: number
}

interface Coef { v: number; x: Exact | null }
const cNum = (v: number): Coef => ({ v, x: Number.isInteger(v) ? X.rational(v) : null })
const cOp = (f: (a: number, b: number) => number, g: (a: Exact, b: Exact) => Exact | null) => (a: Coef, b: Coef): Coef =>
  ({ v: f(a.v, b.v), x: a.x && b.x && g(a.x, b.x) })
const cAdd = cOp((a, b) => a + b, X.add)
const cSub = cOp((a, b) => a - b, X.sub)
const cMul = cOp((a, b) => a * b, X.mul)
const cDiv = cOp((a, b) => a / b, X.div)
const cZero = (c: Coef) => (c.x ? X.isZero(c.x) : Math.abs(c.v) < 1e-13)
const cLatex = (c: Coef): string => show(c.v, c.x, { digits: 10, exact: true }).latex
const toSolution = (c: Coef): Solution => ({ value: c.x ? X.toNumber(c.x) : c.v, exact: c.x })

const MAX_DEGREE = 8

/** Coefficients of n as a polynomial in x, lowest degree first; null when it is not one. */
export function polynomial(n: Node, x: string, env: Env): Coef[] | null {
  let hasX = false
  walk(n, (k) => { if (k.type === 'var' && k.name === x) hasX = true })
  if (!hasX) {
    const v = evaluate(n, env)
    return typeof v === 'number' ? [{ v, x: evalExact(n, env) }] : null
  }
  const combine = (a: Coef[], b: Coef[], f: typeof cAdd) =>
    Array.from({ length: Math.max(a.length, b.length) }, (_, i) => f(a[i] ?? cNum(0), b[i] ?? cNum(0)))
  const times = (a: Coef[], b: Coef[]) => {
    const out: Coef[] = Array.from({ length: a.length + b.length - 1 }, () => cNum(0))
    a.forEach((p, i) => b.forEach((q, j) => { out[i + j] = cAdd(out[i + j], cMul(p, q)) }))
    return out
  }
  switch (n.type) {
    case 'var': return [cNum(0), cNum(1)]
    case 'paren': case 'pos': return polynomial(n.arg, x, env)
    case 'neg': return polynomial(n.arg, x, env)?.map((c) => cSub(cNum(0), c)) ?? null
    case 'bin': {
      const l = polynomial(n.l, x, env)
      const r = polynomial(n.r, x, env)
      if (!l || !r) return null
      switch (n.op) {
        case '+': return combine(l, r, cAdd)
        case '-': return combine(l, r, cSub)
        case '*': return l.length + r.length - 2 <= MAX_DEGREE ? times(l, r) : null
        case '/': return r.length === 1 && !cZero(r[0]) ? l.map((c) => cDiv(c, r[0])) : null
        case '^': {
          const k = r.length === 1 ? r[0].v : NaN
          if (!Number.isInteger(k) || k < 0 || k * (l.length - 1) > MAX_DEGREE) return null
          let out: Coef[] = [cNum(1)]
          for (let i = 0; i < k; i++) out = times(out, l)
          return out
        }
        default: return null
      }
    }
    default: return null
  }
}

const trim = (p: Coef[]): Coef[] => {
  let n = p.length
  while (n > 1 && cZero(p[n - 1])) n--
  return p.slice(0, n)
}

function polyLatex(p: Coef[], xName: string): string {
  const parts: string[] = []
  for (let i = p.length - 1; i >= 0; i--) {
    if (cZero(p[i])) continue
    const power = i === 0 ? '' : i === 1 ? xName : `${xName.trim()}^{${i}}`
    let c = cLatex(p[i])
    if (p[i].x && p[i].x!.terms.length > 1) c = `\\left(${c}\\right)`
    if (i && c === '1') c = ''
    if (i && c === '-1') c = '-'
    parts.push((parts.length && !c.startsWith('-') ? '+' : '') + c + power)
  }
  return parts.join('') || '0'
}

export function solveEquation(eq: RelNode, x: string, env: Env): EquationResult {
  const { [x]: _drop, ...vars } = env.vars
  const { [x]: _dropExact, ...exact } = env.exact
  const { [x]: _dropBroken, ...broken } = env.broken
  const inner: Env = { ...env, vars, exact, broken }
  const name = nameLatex(x)
  const steps: Step[] = [{ key: 'start', latex: toLatex(eq) }]
  const diff = bin('-', eq.l, eq.r)
  const raw = polynomial(diff, x, inner)

  if (raw) {
    const p = trim(raw)
    const std = `${polyLatex(p, name)}=0`
    if (p.length === 1) {
      const always = cZero(p[0])
      steps.push({ key: always ? 'identity' : 'noSolution', latex: std })
      return { unknown: x, solutions: [], steps, scope: always ? 'all' : 'none' }
    }
    if (p.length === 2) {
      const [b, a] = p
      const minusB = cSub(cNum(0), b)
      steps.push({ key: 'collect', latex: `${polyLatex([cNum(0), a], name)}=${cLatex(minusB)}` })
      const s = cDiv(minusB, a)
      if (Math.abs(a.v - 1) > 1e-15) steps.push({ key: 'divideBy', params: { value: show(a.v, a.x, { digits: 10, exact: true }).plain }, latex: `${name}=\\frac{${cLatex(minusB)}}{${cLatex(a)}}` })
      steps.push({ key: 'solution', latex: `${name}=${cLatex(s)}` })
      return { unknown: x, solutions: [toSolution(s)], steps, scope: 'exact' }
    }
    if (p.length === 3) return quadratic(p, name, x, steps, env.complex)
    steps.push({ key: 'standardForm', latex: std })
    // Rational roots first, then whatever is left numerically.
    const f = (t: number) => p.reduceRight((s, c) => s * t + c.v, 0)
    const bound = 1 + Math.max(...p.slice(0, -1).map((c) => Math.abs(c.v / p[p.length - 1].v)))
    const roots = findRoots(f, -bound, bound, 4000).map((r) => exactify(r, p))
    steps.push({ key: roots.length ? 'numeric' : 'noSolution' }, ...rootSteps(roots, name))
    return { unknown: x, solutions: roots, steps, scope: roots.length ? 'exact' : 'none' }
  }

  // Not a polynomial: search one natural window, e.g. a full turn for trig equations.
  let trig = false
  walk(diff, (n) => { if (n.type === 'call' && /^(sin|cos|tan|cot|sec|csc)$/.test(n.fn)) trig = true })
  const turn = env.angle === 'DEG' ? 360 : env.angle === 'GRAD' ? 400 : 2 * Math.PI
  const window: [number, number] = trig ? [0, turn] : [-100, 100]
  const scope = numericScope(inner)
  const f = compile(diff, env.angle)
  const g = (t: number) => { scope[x] = t; return f(scope) }
  const roots = findRoots(g, window[0], window[1], trig ? 1440 : 8000).map((r): Solution => {
    if (trig && env.angle === 'RAD') {
      const k = snap(r / Math.PI, 1e-9)
      for (let d = 1; d <= 12; d++) if (Number.isInteger(Math.round(k * d * 1e8) / 1e8)) return { value: k * Math.PI, exact: X.mul(X.rational(Math.round(k * d), d), X.PI_EXACT) }
    }
    const s = snap(r, 1e-9)
    return { value: s, exact: s !== r || Number.isInteger(s) ? rationalize(s) : null }
  })
  steps.push({ key: roots.length ? 'intervals' : 'noSolution', params: { a: show(window[0], null, { digits: 5, exact: false }).plain, b: show(window[1], null, { digits: 5, exact: false }).plain } }, ...rootSteps(roots, name))
  return { unknown: x, solutions: roots, steps, scope: 'interval', window }
}

const rootSteps = (roots: Solution[], name: string): Step[] =>
  roots.length ? [{ key: 'solutions', latex: roots.map((r, i) => `${name}_{${i + 1}}=${show(r.value, r.exact, { digits: 8, exact: true }).latex}`).join(',\\;') }] : []

function rationalize(x: number): Exact | null {
  for (let d = 1; d <= 60; d++) if (Math.abs(x * d - Math.round(x * d)) < 1e-9) return X.rational(Math.round(x * d), d)
  return null
}

function exactify(r: number, p: Coef[]): Solution {
  const q = rationalize(r)
  if (q) {
    let s: Exact | null = X.ZERO
    for (let i = p.length - 1; i >= 0 && s; i--) { const c = p[i].x; const m: Exact | null = X.mul(s, q); s = c && m && X.add(m, c) }
    if (s && X.isZero(s)) return { value: X.toNumber(q), exact: q }
  }
  return { value: r, exact: null }
}

function quadratic(p: Coef[], name: string, x: string, steps: Step[], complex: boolean): EquationResult {
  const [c, b, a] = p
  steps.push({ key: 'standardForm', latex: `${polyLatex(p, name)}=0` })
  steps.push({ key: 'identify', latex: `a=${cLatex(a)},\\quad b=${cLatex(b)},\\quad c=${cLatex(c)}` })
  const fourAC = cMul(cNum(4), cMul(a, c))
  const d = cSub(cMul(b, b), fourAC)
  const par = (k: Coef) => (k.v < 0 || (k.x?.terms.length ?? 1) > 1 ? `\\left(${cLatex(k)}\\right)` : cLatex(k))
  steps.push({ key: 'discriminant', latex: `\\Delta=b^{2}-4ac=${par(b)}^{2}-4\\cdot ${par(a)}\\cdot ${par(c)}=${cLatex(d)}` })
  const twoA = cMul(cNum(2), a)
  const minusB = cSub(cNum(0), b)
  const base = { unknown: x, discriminant: d.v }
  if (cZero(d)) {
    const s = cDiv(minusB, twoA)
    steps.push({ key: 'discZero' }, { key: 'solution', latex: `${name}=\\frac{-b}{2a}=${cLatex(s)}` })
    return { ...base, solutions: [toSolution(s)], steps, scope: 'exact' }
  }
  if (d.v < 0) {
    if (!complex) {
      steps.push({ key: 'discNeg' })
      return { ...base, solutions: [], steps, scope: 'none' }
    }
    const re = -b.v / (2 * a.v)
    const im = Math.sqrt(-d.v) / (2 * Math.abs(a.v))
    const sols: Solution[] = [{ value: { re, im }, exact: null }, { value: { re, im: -im }, exact: null }]
    steps.push({ key: 'discNegComplex' }, ...rootSteps(sols, name))
    return { ...base, solutions: sols, steps, scope: 'exact' }
  }
  steps.push({ key: 'discPos' })
  steps.push({ key: 'quadFormula', latex: `${name}_{1,2}=\\frac{-b\\pm\\sqrt{\\Delta}}{2a}=\\frac{${cLatex(minusB)}\\pm\\sqrt{${cLatex(d)}}}{${cLatex(twoA)}}` })
  const root: Coef = { v: Math.sqrt(d.v), x: d.x && X.sqrt(d.x) }
  const sols = [cDiv(cAdd(minusB, root), twoA), cDiv(cSub(minusB, root), twoA)].map(toSolution).sort((p1, p2) => (p1.value as number) - (p2.value as number))
  steps.push(...rootSteps(sols, name))
  return { ...base, solutions: sols, steps, scope: 'exact' }
}

export function numericScope(env: Env): Scope {
  const s = Object.create(null) as Scope
  for (const [k, v] of Object.entries(env.vars)) if (typeof v === 'number') s[k] = v
  return s
}

export interface Interval { lo: number; hi: number; loExact: Exact | null; hiExact: Exact | null; closed: boolean }

/** Polynomial inequality by the sign-chart method. Null when the expression is not a polynomial. */
export function solveInequality(eq: RelNode, x: string, env: Env): { intervals: Interval[]; latex: string; steps: Step[] } | null {
  const poly = polynomial(bin('-', eq.l, eq.r), x, { ...env, vars: Object.fromEntries(Object.entries(env.vars).filter(([k]) => k !== x)) })
  if (!poly || eq.op === '=' || eq.op === '!=') return null
  const p = trim(poly)
  const f = (t: number) => p.reduceRight((s, c) => s * t + c.v, 0)
  const op: RelOp = eq.op
  const holds = (y: number) => (op === '<' ? y < 0 : op === '>' ? y > 0 : op === '<=' ? y <= 0 : y >= 0)
  const strict = eq.op === '<' || eq.op === '>'
  const res = p.length > 1 ? solveEquation({ ...eq, op: '=' }, x, { ...env, complex: false }) : null
  const roots = (res?.solutions ?? []).filter((s) => typeof s.value === 'number') as { value: number; exact: Exact | null }[]
  // Walk the number line as gap, point, gap, point, …, gap and join neighbouring pieces that hold.
  const merged: Interval[] = []
  let open: Interval | null = null
  const extend = (ok: boolean, lo: number, hi: number, loExact: Exact | null, hiExact: Exact | null) => {
    if (!ok) { open = null; return }
    if (open) { open.hi = hi; open.hiExact = hiExact } else { open = { lo, hi, loExact, hiExact, closed: !strict }; merged.push(open) }
  }
  for (let i = 0; i <= roots.length; i++) {
    const [l, r] = [roots[i - 1], roots[i]]
    const mid = l && r ? (l.value + r.value) / 2 : l ? l.value + 1 : r ? r.value - 1 : 0
    extend(holds(f(mid)), l?.value ?? -Infinity, r?.value ?? Infinity, l?.exact ?? null, r?.exact ?? null)
    if (r) extend(!strict, r.value, r.value, r.exact, r.exact)
  }
  const name = nameLatex(x)
  const [lt, le] = ['<', '\\le ']
  const val = (v: number, e: Exact | null) => show(v, e, { digits: 8, exact: true }).latex
  const latex = !merged.length ? '\\varnothing' : merged.map((o) => {
    const c = o.closed ? le : lt
    if (o.lo === o.hi) return `${name}=${val(o.lo, o.loExact)}`
    if (o.lo === -Infinity && o.hi === Infinity) return `${name}\\in\\mathbb{R}`
    if (o.lo === -Infinity) return `${name}${c}${val(o.hi, o.hiExact)}`
    if (o.hi === Infinity) return `${name}${o.closed ? '\\ge ' : '>'}${val(o.lo, o.loExact)}`
    return `${val(o.lo, o.loExact)}${c}${name}${c}${val(o.hi, o.hiExact)}`
  }).join('\\;\\lor\\;')
  return { intervals: merged, latex, steps: [{ key: 'start', latex: toLatex(eq) }, ...(res?.steps.slice(1) ?? []), { key: 'result', latex }] }
}

export interface SystemResult { status: 'unique' | 'none' | 'infinite'; values: { name: string; sol: Solution }[]; steps: Step[] }

/** 2×2 or 3×3 linear system by Cramer's rule, exact when the coefficients are. */
export function solveSystem(eqs: RelNode[], names: string[], env: Env): SystemResult {
  const zeros = Object.fromEntries(names.map((n) => [n, 0]))
  const at = (n: Node, point: Record<string, number>): Coef => {
    const e: Env = { ...env, vars: { ...env.vars, ...point }, exact: { ...env.exact, ...Object.fromEntries(Object.entries(point).map(([k, v]) => [k, X.rational(v)])) } }
    const v: Value = evaluate(n, e)
    if (typeof v !== 'number') throw new CalcError('NOT_A_NUMBER', n.span)
    return { v, x: evalExact(n, e) }
  }
  const A: Coef[][] = []
  const B: Coef[] = []
  for (const eq of eqs) {
    const f = bin('-', eq.l, eq.r)
    const c0 = at(f, zeros)
    const row = names.map((n) => cSub(at(f, { ...zeros, [n]: 1 }), c0))
    const probe = Object.fromEntries(names.map((n, i) => [n, i + 2]))
    const linear = row.reduce((s, c, i) => s + c.v * (i + 2), c0.v)
    if (Math.abs(at(f, probe).v - linear) > 1e-9 * Math.max(1, Math.abs(linear))) throw new CalcError('NOT_A_NUMBER', eq.span, { token: 'nonlinear' })
    A.push(row)
    B.push(cSub(cNum(0), c0))
  }
  const det = (m: Coef[][]): Coef =>
    m.length === 1 ? m[0][0] : m[0].reduce((s, c, j) => {
      const minor = det(m.slice(1).map((r) => r.filter((_, k) => k !== j)))
      return (j % 2 ? cSub : cAdd)(s, cMul(c, minor))
    }, cNum(0))
  const tex = (m: Coef[][]) => `\\begin{vmatrix}${m.map((r) => r.map(cLatex).join('&')).join('\\\\')}\\end{vmatrix}`
  const D = det(A)
  const steps: Step[] = [
    { key: 'start', latex: `\\begin{cases}${eqs.map((e) => toLatex(e)).join('\\\\')}\\end{cases}` },
    { key: 'cramerDet', latex: `D=${tex(A)}=${cLatex(D)}` },
  ]
  const Ds = names.map((_, j) => A.map((r, i) => r.map((c, k) => (k === j ? B[i] : c))))
  const dets = Ds.map(det)
  if (cZero(D)) {
    const none = dets.some((d) => !cZero(d))
    steps.push({ key: 'cramerZero', params: { none: none ? '1' : '' } })
    return { status: none ? 'none' : 'infinite', values: [], steps }
  }
  const values = names.map((n, j) => {
    const s = cDiv(dets[j], D)
    const nm = nameLatex(n).trim()
    steps.push({ key: 'cramerX', params: { name: n }, latex: `${nm}=\\frac{D_{${nm}}}{D}=\\frac{${tex(Ds[j])}}{${cLatex(D)}}=\\frac{${cLatex(dets[j])}}{${cLatex(D)}}=${cLatex(s)}` })
    return { name: n, sol: toSolution(s) }
  })
  return { status: 'unique', values, steps }
}
