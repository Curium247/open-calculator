import { bin, children, num, unparen, walk, type Node, type RelNode, type RelOp } from './ast'
import { CALCULUS, compile, work, type Scope } from './compile'
import { CalcError } from './errors'
import { evalExact, evaluate, type Complex, type Env, type Value } from './evaluate'
import * as X from './exact'
import type { Exact } from './exact'
import { nameLatex, toLatex } from './latex'
import { freeVars, TRIG } from './names'
import { findRoots, refineRoot, snap } from './numeric'
import { show } from './present'
import { print } from './print'
import { complexRoots, identityPieces, polynomialRoots, searchRoots, squareFree, type Stretch } from './roots'
import type { Step } from './steps'
import { plainPercent } from './symbolic'

export interface Solution { value: number | Complex; exact: Exact | null }
export interface EquationResult {
  unknown: string
  solutions: Solution[]
  steps: Step[]
  /** 'all': true for every x. 'none': no solution. 'interval': numeric search over a finite window. */
  scope: 'all' | 'none' | 'exact' | 'interval'
  window?: [number, number]
  discriminant?: number
  /** Set when whole intervals solve the equation, as for |x| = x. */
  region?: string
}

interface Coef { v: number; x: Exact | null }
const cNum = (v: number): Coef => ({ v, x: Number.isInteger(v) ? X.rational(v) : null })
const cOp = (f: (a: number, b: number) => number, g: (a: Exact, b: Exact) => Exact | null) => (a: Coef, b: Coef): Coef =>
{
  const x = a.x && b.x && g(a.x, b.x)
  const q = x && X.asFraction(x)
  return { v: q ? q.valueOf() : f(a.v, b.v), x }
}
const cAdd = cOp((a, b) => a + b, X.add)
const cSub = cOp((a, b) => a - b, X.sub)
const cMul = cOp((a, b) => a * b, X.mul)
const cDiv = cOp((a, b) => a / b, X.div)
const cZero = (c: Coef) => (c.x ? X.isZero(c.x) : Math.abs(c.v) < 1e-13)
const cLatex = (c: Coef): string => show(c.v, c.x, { digits: 10, exact: true }).latex
const toSolution = (c: Coef): Solution => ({ value: c.v, exact: c.x })

const MAX_DEGREE = 8

const combine = (a: Coef[], b: Coef[], f: typeof cAdd) =>
  Array.from({ length: Math.max(a.length, b.length) }, (_, i) => f(a[i] ?? cNum(0), b[i] ?? cNum(0)))
const times = (a: Coef[], b: Coef[]) => {
  const out: Coef[] = Array.from({ length: a.length + b.length - 1 }, () => cNum(0))
  a.forEach((p, i) => b.forEach((q, j) => { out[i + j] = cAdd(out[i + j], cMul(p, q)) }))
  return out
}

/** Coefficients of n as a polynomial in x, lowest degree first; null when it is not one. */
export function polynomial(f: Node, x: string, env: Env): Coef[] | null {
  return coefficients(plainPercent(f), x, env)
}

function coefficients(n: Node, x: string, env: Env): Coef[] | null {
  if (!freeVars(n).has(x)) {
    const v = evaluate(n, env)
    return typeof v === 'number' ? [{ v, x: evalExact(n, env) }] : null
  }
  const polynomial = coefficients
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

/** Top and bottom of n as one fraction, with every polynomial that must stay non-zero for n to exist. */
interface Ratio { p: Coef[]; q: Coef[]; bans: Coef[][] }
function ratio(n: Node, x: string, env: Env): Ratio | null {
  const poly = coefficients(n, x, env)
  if (poly) return { p: poly, q: [cNum(1)], bans: [] }
  const small = (r: Ratio): Ratio | null => (Math.max(r.p.length, r.q.length) - 1 <= MAX_DEGREE ? r : null)
  switch (n.type) {
    case 'paren': case 'pos': return ratio(n.arg, x, env)
    case 'neg': { const a = ratio(n.arg, x, env); return a && { ...a, p: a.p.map((c) => cSub(cNum(0), c)) } }
    case 'bin': {
      const [a, b] = [ratio(n.l, x, env), n.op === '^' ? null : ratio(n.r, x, env)]
      if (!a) return null
      if (n.op === '^') {
        const e = coefficients(n.r, x, env)
        const k = e?.length === 1 ? e[0].v : NaN
        if (!Number.isInteger(k) || k === 0 || Math.abs(k) > MAX_DEGREE) return null
        let out: Ratio | null = { p: [cNum(1)], q: [cNum(1)], bans: a.bans }
        for (let i = 0; i < Math.abs(k) && out; i++) out = small({ p: times(out.p, a.p), q: times(out.q, a.q), bans: a.bans })
        return out && (k > 0 ? out : { p: out.q, q: out.p, bans: [...a.bans, a.p] })
      }
      if (!b) return null
      const bans = [...a.bans, ...b.bans]
      switch (n.op) {
        case '+': case '-': {
          const f = n.op === '+' ? cAdd : cSub
          const same = a.q.length === b.q.length && a.q.every((c, i) => cZero(cSub(c, b.q[i])))
          return same ? { p: combine(a.p, b.p, f), q: a.q, bans } : small({ p: combine(times(a.p, b.q), times(b.p, a.q), f), q: times(a.q, b.q), bans })
        }
        case '*': return small({ p: times(a.p, b.p), q: times(a.q, b.q), bans })
        case '/': {
          if (trim(b.p).every(cZero)) throw new CalcError('DIV_ZERO', n.r.span, { den: print(n.r) })
          return small({ p: times(a.p, b.q), q: times(a.q, b.p), bans: [...bans, b.p] })
        }
        default: return null
      }
    }
    default: return null
  }
}

/** Whether a polynomial vanishes at a root, exactly where the root is exact. */
function vanishes(p: Coef[], s: Solution): boolean {
  if (typeof s.value !== 'number') {
    let [re, im, size] = [0, 0, 0]
    const r = Math.hypot(s.value.re, s.value.im)
    for (let i = p.length - 1; i >= 0; i--) { [re, im] = [re * s.value.re - im * s.value.im + p[i].v, re * s.value.im + im * s.value.re]; size = size * r + Math.abs(p[i].v) }
    return Math.hypot(re, im) <= 1e-9 * size
  }
  const x = s.exact && valueAt(p, s.exact)
  if (x) return X.isZero(x)
  let [y, size] = [0, 0]
  for (let i = p.length - 1; i >= 0; i--) { y = y * s.value + p[i].v; size = size * Math.abs(s.value) + Math.abs(p[i].v) }
  return Math.abs(y) <= 1e-10 * size
}
function valueAt(p: Coef[], x: Exact): Exact | null {
  let s: Exact | null = X.ZERO
  for (let i = p.length - 1; i >= 0 && s; i--) { const m: Exact | null = X.mul(s, x); const c = p[i].x; s = c && m && X.add(m, c) }
  return s
}

export function solveEquation(eq: RelNode, x: string, env: Env): EquationResult {
  const { [x]: _drop, ...vars } = env.vars
  const { [x]: _dropExact, ...exact } = env.exact
  const { [x]: _dropBroken, ...broken } = env.broken
  const inner: Env = { ...env, vars, exact, broken }
  const name = nameLatex(x)
  const steps: Step[] = [{ key: 'start', latex: toLatex(eq) }]
  const [left, right] = [plainPercent(eq.l), plainPercent(eq.r)]
  const diff = bin('-', left, right)

  const raw = coefficients(diff, x, inner)
  if (raw) return solvePolynomial(trim(raw), name, x, steps, env.complex)

  const frac = ratio(diff, x, inner)
  if (frac) {
    const p = trim(frac.p)
    const bans = frac.bans.map(trim).filter((b) => b.length > 1)
    steps.push({ key: 'multiplyBoth', latex: `${polyLatex(p, name)}=0` })
    const banned = (s: Solution) => bans.some((b) => vanishes(b, s))
    if (p.length === 1 && cZero(p[0])) {
      // Both sides are equal wherever the denominators allow.
      const holes = bans.flatMap((b) => solvePolynomial(b, name, x, [], false).solutions).filter((s) => typeof s.value === 'number') as { value: number; exact: Exact | null }[]
      const cuts = holes.sort((a, b) => a.value - b.value).filter((s, i) => i === 0 || s.value - holes[i - 1].value > 1e-9)
      if (!cuts.length) { steps.push({ key: 'identity' }); return { unknown: x, solutions: [], steps, scope: 'all' } }
      const ends = [-Infinity, ...cuts.map((c) => c.value), Infinity]
      const region = ends.slice(1).map((hi, i) => stretchLatex(name, { lo: ends[i], hi, loClosed: false, hiClosed: false }, cuts[i - 1]?.exact ?? null, cuts[i]?.exact ?? null)).join('\\;\\lor\\;')
      steps.push({ key: 'result', latex: region })
      return { unknown: x, solutions: [], steps, scope: 'exact', region }
    }
    const res = solvePolynomial(p, name, x, steps, env.complex)
    const kept = res.solutions.filter((s) => !banned(s))
    if (kept.length === res.solutions.length) return res
    const after: Step[] = kept.length ? [{ key: 'rejected' }, ...rootSteps(kept, name)] : [{ key: 'rejected' }, { key: 'noSolution' }]
    return { unknown: x, solutions: kept, steps: [...res.steps, ...after], scope: kept.length ? 'exact' : 'none' }
  }

  // uⁿ = 0 exactly when u = 0. High powers are far too flat around the root to find it by searching.
  const flat = unparen(right)
  const power = unparen(left)
  if (flat.type === 'num' && flat.value === 0 && power.type === 'bin' && power.op === '^' && !freeVars(power.r).has(x)) {
    const k = evaluate(power.r, inner)
    if (typeof k === 'number' && k > 0) {
      const base = solveEquation({ ...eq, l: power.l, r: flat }, x, env)
      return { ...base, steps: [...steps, ...base.steps] }
    }
  }

  if (env.complex) {
    const z = complexPolynomial(diff, x, inner)
    if (z === 'all') {
      steps.push({ key: 'identity' })
      return { unknown: x, solutions: [], steps, scope: 'all' }
    }
    if (z) {
      steps.push(...(z.length ? rootSteps(z, name) : [{ key: 'noSolution' } as Step]))
      return { unknown: x, solutions: z, steps, scope: z.length ? 'exact' : 'none' }
    }
  }
  return numericSearch(left, right, x, name, steps, inner)
}

function solvePolynomial(p: Coef[], name: string, x: string, steps: Step[], complex: boolean): EquationResult {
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
  if (p.length === 3) return quadratic(p, name, x, steps, complex)
  steps.push({ key: 'standardForm', latex: std })
  // Without repeated factors every root is a clean crossing.
  const simple = p.every((c) => c.x) ? squareFree(p.map((c) => c.x!)) : null
  const coefs = simple ? simple.map(X.toNumber) : p.map((c) => c.v)
  const roots: Solution[] = polynomialRoots(coefs, simple ? 1e-16 : 1e-14).map((r) => exactify(r, p))
  if (complex) roots.push(...complexRoots(coefs).map((value) => ({ value, exact: null })))
  steps.push({ key: roots.length ? 'numeric' : 'noSolution' }, ...rootSteps(roots, name))
  return { unknown: x, solutions: roots, steps, scope: roots.length ? 'exact' : 'none' }
}

/** Equations up to degree two whose coefficients are complex, such as 2z = 4i, read off from sample values. */
function complexPolynomial(diff: Node, x: string, env: Env): Solution[] | 'all' | null {
  let imaginary: Node | null = null
  walk(diff, (n) => { if (n.type === 'var' && n.name !== x && ((n.name === 'i' && !Object.hasOwn(env.vars, 'i')) || typeof env.vars[n.name] === 'object')) imaginary ??= n })
  if (!imaginary) return null
  // Searching for real numbers would miss the answer, so anything beyond degree two is refused.
  const beyond = new CalcError('NOT_A_NUMBER', (imaginary as Node).span, { token: print(imaginary) })
  const re = (v: number): Node => num(v)
  const f = (v: number): Node | null => {
    let y: Value
    try { y = evaluate(diff, { ...env, vars: { ...env.vars, [x]: v } }) } catch (e) { if (e instanceof CalcError) throw beyond; throw e }
    return typeof y === 'number' ? re(y) : 're' in y ? bin('+', re(y.re), bin('*', re(y.im), { type: 'var', name: 'i', span: diff.span })) : null
  }
  const calc = (n: Node) => evaluate(n, { ...env, vars: {}, exact: {} })
  const [y0, y1, y2, y3, y4] = [0, 1, -1, 2.5, -1.7].map(f)
  if (!y0 || !y1 || !y2 || !y3 || !y4) throw beyond
  const half = (n: Node) => bin('/', n, num(2))
  const [a, b, c] = [bin('-', half(bin('+', y1, y2)), y0), half(bin('-', y1, y2)), y0]
  const big = (v: Value): number => (typeof v === 'number' ? Math.abs(v) : 're' in v ? Math.hypot(v.re, v.im) : NaN)
  const size = Math.max(...[a, b, c].map((n) => big(calc(n))))
  for (const [t, y] of [[2.5, y3], [-1.7, y4]] as const) {
    const guess = bin('+', bin('*', bin('+', bin('*', a, num(t)), b), num(t)), c)
    if (!(big(calc(bin('-', guess, y))) <= 1e-9 * size)) throw beyond
  }
  const solution = (n: Node): Solution => { const v = calc(n); return { value: typeof v === 'number' || 're' in v ? v : NaN, exact: typeof v === 'number' && Number.isInteger(v) ? X.rational(v) : null } }
  const zero = num(0)
  if (size === 0) return 'all'
  if (big(calc(a)) <= 1e-12 * size) return big(calc(b)) <= 1e-12 * size ? [] : [solution(bin('/', bin('-', zero, c), b))]
  const root = bin('^', bin('-', bin('*', b, b), bin('*', num(4), bin('*', a, c))), num(0.5))
  const two = bin('*', num(2), a)
  const both = (['+', '-'] as const).map((op) => solution(bin('/', bin(op, bin('-', zero, b), root), two)))
  const gap = (p: Solution, q: Solution) => { const [u, w] = [p, q].map((s) => (typeof s.value === 'number' ? { re: s.value, im: 0 } : s.value)); return Math.hypot(u.re - w.re, u.im - w.im) }
  return gap(both[0], both[1]) < 1e-9 ? [both[0]] : both
}

/** Where parts of n stop existing: zeros of denominators, of roots and logarithms, and the poles of tan and its kin. */
function edges(n: Node, x: string, env: Env, turn: number): number[] {
  const out: number[] = []
  const zeros = (m: Node, at: readonly number[] = [0]) => {
    const p = freeVars(m).has(x) ? coefficients(m, x, env) : null
    if (p) at.forEach((v) => out.push(...polynomialRoots([p[0].v - v, ...p.slice(1).map((c) => c.v)])))
  }
  const quarters = Array.from({ length: 33 }, (_, i) => ((i - 16) * turn) / 4)
  const look = (m: Node, below: boolean): void => {
    // The letter of a sum or an integral has no value outside it.
    if (m.type === 'call' && CALCULUS.has(m.fn)) return
    children(m).forEach((c, i) => look(c, below || (m.type === 'bin' && m.op === '/' && i === 1)))
    if (m.type === 'bin' && m.op === '/') zeros(m.r)
    if (m.type === 'bin' && m.op === '^') zeros(m.l)
    if (m.type !== 'call' || !m.args.length) return
    if (m.fn === 'sqrt' || m.fn === 'root') zeros(m.args[0])
    // 1/ln(u) has a pole at u = 1 as well.
    if (m.fn === 'ln' || m.fn === 'log') zeros(m.args[0], [0, 1])
    if (TRIG.has(m.fn) && (below || !['sin', 'cos'].includes(m.fn))) zeros(m.args[0], quarters)
  }
  look(n, false)
  return out.filter(Number.isFinite).slice(0, 120)
}

/** The terms of a sum, from which cancelled digits can be judged. */
const addends = (n: Node): Node[] =>
  n.type === 'paren' || n.type === 'neg' || n.type === 'pos' ? addends(n.arg)
    : n.type === 'bin' && (n.op === '+' || n.op === '-') && n.r.type !== 'percent' ? [...addends(n.l), ...addends(n.r)] : [n]

/** How often a whole search may evaluate the bodies of integrals and the like. */
const SEARCH_BUDGET = 15_000_000

/**
 * Equations with x inside a derivative, integral, sum or limit. Such values carry errors of their own: a slope
 * of 10⁻¹² may stand for 0 or not. So this looks for single roots in one window and claims nothing about stretches.
 */
function calculusSearch(left: Node, right: Node, x: string, name: string, steps: Step[], env: Env): EquationResult {
  let [trig, slopes] = [false, false]
  for (const side of [left, right]) walk(side, (n) => { if (n.type === 'call') { trig ||= TRIG.has(n.fn); slopes ||= n.fn === 'deriv' } })
  const turn = env.angle === 'DEG' ? 360 : env.angle === 'GRAD' ? 400 : 2 * Math.PI
  const window: [number, number] = trig ? [0, turn] : [-100, 100]
  const scope = numericScope(env)
  const [l, r] = [left, right].map((n) => compile(n, env.angle, true))
  const f = (t: number) => {
    scope[x] = t
    const y = l(scope) - r(scope)
    return Number.isFinite(y) ? y : NaN
  }
  const before = work
  for (let i = 0; i <= 40; i++) f(window[0] + ((window[1] - window[0]) * (i + 0.3)) / 41)
  const samples = Math.max(200, Math.min(trig ? 1440 : 8000, Math.round((SEARCH_BUDGET * 41) / (work - before))))
  const gap = (window[1] - window[0]) / samples
  /** A jump over 0, as of floor(x) − 1/2, is as high close by as further away. */
  const jumps = (t: number): boolean => {
    const rise = (h: number) => Math.abs(f(t + h) - f(t - h))
    const around = Math.max(...[t - gap, t + gap].map((u) => Math.abs(f(u))).filter(Number.isFinite), 0)
    // 8·floor(x) = x² holds at 0 itself, whatever happens beside it.
    if (rise(1e-9) > 0.5 * rise(1e-7) && rise(1e-7) > 0.01 * around) return Math.abs(f(t)) > 1e-9 * around
    // Slopes are measured across 0.001, which turns the jump of the slope of |x| into a steep ramp between two levels.
    const unit = 2.5e-3 * Math.max(1, Math.abs(t))
    return slopes && [-1, 1].every((side) => Math.abs(f(t + side * unit) - f(t + 4 * side * unit)) < 0.1 * rise(unit)) && rise(unit) > 0.01 * around
  }
  let found = findRoots(f, window[0], window[1], samples)
  // Between the edge of a domain and the next sample: ln(x) = 1 + ∫ has its first root near 0.
  // Any closer than 10⁻⁸ it would be shown as the edge itself, where the equation has no value.
  for (const m of new Set([...edges(left, x, env, turn), ...edges(right, x, env, turn)])) {
    for (const side of [-1, 1]) {
      const [p, q] = [m + side * 1e-8 * Math.max(1, Math.abs(m)), m + side * gap]
      if (Number.isFinite(f(m)) || Math.min(p, q) < window[0] || Math.max(p, q) > window[1] || !(f(p) * f(q) < 0)) continue
      // Tending to 0 at the edge itself, only rounding gives it a sign there.
      if (Math.abs(f(p)) < 1e-6 * Math.abs(f(q))) continue
      const r = refineRoot(f, Math.min(p, q), Math.max(p, q))
      if (Math.abs(f(r)) <= Math.min(Math.abs(f(p)), Math.abs(f(q))) + 1e-9 && !found.some((o) => Math.abs(o - r) < 1e-6)) found.push(r)
    }
  }
  found.sort((p, q) => p - q)
  if (found.length <= 100) found = found.filter((t) => !jumps(t))
  const roots = found.map((r): Solution => {
    if (trig && env.angle === 'RAD') {
      const k = snap(r / Math.PI, 1e-9)
      for (let d = 1; d <= 12; d++) if (Number.isInteger(Math.round(k * d * 1e8) / 1e8)) return { value: k * Math.PI, exact: X.mul(X.rational(Math.round(k * d), d), X.PI_EXACT) }
    }
    const s = snap(r, 1e-9)
    return { value: s, exact: s !== r || Number.isInteger(s) ? rationalize(s) : null }
  })
  const [from, to] = window.map((w) => show(w, null, { digits: 5, exact: false }).plain)
  steps.push({ key: roots.length ? 'intervals' : 'noSolution', params: { a: from, b: to } }, ...rootSteps(roots, name))
  return { unknown: x, solutions: roots, steps, scope: 'interval', window }
}

/** Not a polynomial: search one natural window, e.g. a full turn for trig equations, then further out. */
function numericSearch(left: Node, right: Node, x: string, name: string, steps: Step[], env: Env): EquationResult {
  let calculus = false
  for (const side of [left, right]) walk(side, (n) => { if (n.type === 'call' && CALCULUS.has(n.fn) && freeVars(n).has(x)) calculus = true })
  if (calculus) return calculusSearch(left, right, x, name, steps, env)
  let inTrig = false
  let outside = false
  const look = (n: Node, within: boolean): void => {
    if (n.type === 'var' && n.name === x) { if (!within) outside = true }
    const trig = n.type === 'call' && TRIG.has(n.fn) && freeVars(n).has(x)
    if (trig) inTrig = true
    children(n).forEach((c) => look(c, within || trig))
  }
  look(left, false)
  look(right, false)
  const turn = env.angle === 'DEG' ? 360 : env.angle === 'GRAD' ? 400 : 2 * Math.PI
  const scope = numericScope(env)
  const at = (n: Node) => { const c = compile(n, env.angle); return (t: number) => { scope[x] = t; return c(scope) } }
  const [f, g] = [at(left), at(right)]
  const even = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n)

  // A root can hide right beside a pole or at the edge of the domain, so look closely there too.
  const marks = [...new Set([...edges(left, x, env, turn), ...edges(right, x, env, turn)])]
  const close = marks.flatMap((m) => {
    // Around 0 numbers can be far smaller: ln(x) = −50 is solved by 2 · 10⁻²².
    const steps = m === 0 ? Array.from({ length: 120 }, (_, i) => 10 ** (-1 - i / 2)) : Array.from({ length: 17 }, (_, i) => Math.max(1, Math.abs(m)) * 10 ** (-1 - i / 2))
    return [m, ...steps.flatMap((d) => [m - d, m + d])]
  })
  const grid = (xs: number[]) => {
    const [a, b] = [xs[0], xs[xs.length - 1]]
    return close.length ? [...new Set([...xs, ...close.filter((t) => t > a && t < b)])].sort((p, q) => p - q) : xs
  }
  const periodic = inTrig && !outside
  let window: [number, number] = periodic ? [0, turn] : inTrig ? [-turn, turn] : [-100, 100]
  const core = even(window[0], window[1], inTrig ? 2880 : 8000)
  // Ever larger steps out to ±10⁹, since log(x) = 3 is solved by 1000.
  const far = inTrig ? [] : Array.from({ length: 1700 }, (_, i) => 100 * 1.0095 ** (i + 1))
  const samples = grid([...far.map((t) => -t).reverse(), ...core, ...far])

  const terms = [...addends(left), ...addends(right)].map(at)
  const parts: Node[] = []
  const collect = (n: Node): void => {
    if (n.type === 'call' && CALCULUS.has(n.fn)) return
    if (n.type !== 'var' && freeVars(n).has(x)) parts.push(n)
    children(n).forEach(collect)
  }
  collect(left)
  collect(right)
  let measured: ((t: number) => number)[] | undefined
  const overflows = (p: number, q: number) => {
    measured ??= parts.map(at)
    const extreme = (y: number) => Math.abs(y) === Infinity || (y !== 0 && Math.abs(y) < 1e-290)
    return Math.abs(p) > 1e-100 && measured.some((c) => extreme(c(p)) || extreme(c(q)))
  }
  const clues = { terms, overflows, trust: Math.max(...window.map(Math.abs)) }
  const exactly = (t: number) => tidyExact(t, x, left, right, env, (u) => Math.abs(f(u) - g(u)))
  const region = (all: Stretch[]): EquationResult => {
    const bounded = inTrig ? all.map((s) => ({
      lo: s.lo === -Infinity ? window[0] : s.lo, hi: s.hi === Infinity ? window[1] : s.hi,
      loClosed: s.loClosed || s.lo === -Infinity, hiClosed: s.hiClosed || s.hi === Infinity,
    })) : all
    const list = bounded.map((s) => stretchLatex(name, s, exactly(s.lo), exactly(s.hi))).join('\\;\\lor\\;')
    const [a, b] = window.map((w) => show(w, exactly(w), { digits: 8, exact: true }).latex)
    const latex = inTrig ? `${list}\\quad\\left(${a}\\le ${name}\\le ${b}\\right)` : list
    steps.push({ key: 'result', latex })
    return { unknown: x, solutions: [], steps, scope: 'interval', window, region: latex }
  }

  const pieces = identityPieces(f, g, core, samples, clues)
  if (pieces) {
    // A long list of missing points would say less than "true wherever both sides exist".
    if (pieces.length > 1 ? pieces.length <= 12 : pieces[0].lo > -Infinity || pieces[0].hi < Infinity) return region(pieces)
    steps.push({ key: 'identity' })
    return { unknown: x, solutions: [], steps, scope: 'all' }
  }

  let found = searchRoots(f, g, samples, clues)
  // Few samples per wave would mistake the waves of a trig function for others, so the grid stays fine.
  for (let turns = 4; inTrig && outside && turns <= 64 && !found.roots.length && !found.stretches.length; turns *= 4) {
    window = [-turns * turn, turns * turn]
    found = searchRoots(f, g, grid(even(window[0], window[1], turns * 720)), clues)
  }
  // Something that keeps coming back, such as x mod 3 = 1, is listed over the usual window only.
  if (found.roots.length > 20) { const inner = found.roots.filter((r) => Math.abs(r) <= clues.trust); if (inner.length > 10) found.roots = inner }
  if (found.stretches.length) {
    // Isolated solutions join the list as intervals of length 0.
    return region([...found.stretches, ...found.roots.map((r) => ({ lo: r, hi: r, loClosed: true, hiClosed: true }))].sort((a, b) => a.lo - b.lo))
  }
  const roots = found.roots.map((r): Solution => { const exact = exactly(r); return { value: exact ? X.toNumber(exact) : r, exact } })
  const reach = Math.max(0, ...found.roots.map(Math.abs))
  if (!periodic && reach > Math.abs(window[0])) { const far = 10 ** Math.ceil(Math.log10(reach) - 1e-12); window = [-far, far] }
  const [from, to] = window.map((w) => show(w, null, { digits: 5, exact: false }).plain)
  steps.push({ key: 'intervals', params: { a: from, b: to } }, ...rootSteps(roots, name))
  return { unknown: x, solutions: roots, steps, scope: 'interval', window }
}

/** The fraction, or fraction of π, behind a numeric root, once putting it into the equation confirms it. */
function tidyExact(r: number, x: string, left: Node, right: Node, env: Env, miss: (t: number) => number): Exact | null {
  if (!Number.isFinite(r)) return null
  if (Number.isInteger(r)) return X.rational(r)
  const guesses: (Exact | null)[] = [rationalize(r)]
  for (let d = 1; d <= 12; d++) { const k = Math.round((r / Math.PI) * d); if (k && Math.abs((r / Math.PI) * d - k) < 1e-9) { guesses.unshift(X.mul(X.rational(k, d), X.PI_EXACT)); break } }
  for (const g of guesses) {
    if (!g) continue
    const at: Env = { ...env, vars: { ...env.vars, [x]: X.toNumber(g) }, exact: { ...env.exact, [x]: g } }
    const [a, b] = [evalExact(left, at), evalExact(right, at)]
    if (a && b ? X.compare(a, b) === 0 : Math.abs(X.toNumber(g) - r) <= 1e-12 * Math.max(1, Math.abs(r)) && (X.toNumber(g) === r || miss(X.toNumber(g)) <= miss(r))) return g
  }
  return null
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
    const s = valueAt(p, q)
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
  const pair = [cDiv(cAdd(minusB, root), twoA), cDiv(cSub(minusB, root), twoA)]
  // Subtracting nearly equal numbers loses the small root; c/(a·x₁) keeps it.
  const large = b.v > 0 ? 1 : 0
  if (pair[large].v !== 0) pair[1 - large].v = c.v / a.v / pair[large].v
  const sols = pair.map(toSolution).sort((p1, p2) => (p1.value as number) - (p2.value as number))
  steps.push(...rootSteps(sols, name))
  return { ...base, solutions: sols, steps, scope: 'exact' }
}

export function numericScope(env: Env): Scope {
  const s = Object.create(null) as Scope
  for (const [k, v] of Object.entries(env.vars)) if (typeof v === 'number') s[k] = v
  return s
}

/** One piece of a solution set: "1 < x ≤ 2", "x ≥ 0" or "x = 3". */
function stretchLatex(name: string, s: Stretch, loExact: Exact | null, hiExact: Exact | null): string {
  const val = (v: number, e: Exact | null) => show(v, e, { digits: 8, exact: true }).latex
  if (s.lo === s.hi) return `${name}=${val(s.lo, loExact)}`
  if (s.lo === -Infinity && s.hi === Infinity) return `${name}\\in\\mathbb{R}`
  if (s.lo === -Infinity) return `${name}${s.hiClosed ? '\\le ' : '<'}${val(s.hi, hiExact)}`
  if (s.hi === Infinity) return `${name}${s.loClosed ? '\\ge ' : '>'}${val(s.lo, loExact)}`
  return `${val(s.lo, loExact)}${s.loClosed ? '\\le ' : '<'}${name}${s.hiClosed ? '\\le ' : '<'}${val(s.hi, hiExact)}`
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
  const latex = merged.map((o) => stretchLatex(name, { lo: o.lo, hi: o.hi, loClosed: o.closed, hiClosed: o.closed }, o.loExact, o.hiExact)).join('\\;\\lor\\;') || '\\varnothing'
  return { intervals: merged, latex, steps: [{ key: 'start', latex: toLatex(eq) }, ...(res?.steps.slice(1) ?? []), { key: 'result', latex }] }
}

export interface SystemResult { status: 'unique' | 'none' | 'infinite'; values: { name: string; sol: Solution }[]; steps: Step[] }

/** Number of independent rows, by elimination. */
function rank(rows: Coef[][]): number {
  const size = Math.max(...rows.flat().map((c) => Math.abs(c.v)))
  const gone = (c: Coef) => (c.x ? X.isZero(c.x) : Math.abs(c.v) <= 1e-12 * size)
  let left = rows
  let count = 0
  for (let col = 0; col < rows[0].length; col++) {
    const pivot = left.filter((r) => !gone(r[col])).sort((p, q) => Math.abs(q[col].v) - Math.abs(p[col].v))[0]
    if (!pivot) continue
    count++
    left = left.filter((r) => r !== pivot).map((r) => { const k = cDiv(r[col], pivot[col]); return r.map((c, j) => (j === col ? cNum(0) : cSub(c, cMul(k, pivot[j])))) })
  }
  return count
}

/** 2×2 or 3×3 linear system by Cramer's rule, exact when the coefficients are. */
export function solveSystem(eqs: RelNode[], names: string[], env: Env): SystemResult {
  const zeros = Object.fromEntries(names.map((n) => [n, 0]))
  const at = (n: Node, point: Record<string, number>): Coef => {
    const e: Env = { ...env, vars: { ...env.vars, ...point }, exact: { ...env.exact, ...Object.fromEntries(Object.entries(point).map(([k, v]) => [k, X.rational(Math.round(v * 100), 100)])) } }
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
    for (const spread of [1, -0.37]) {
      const probe = Object.fromEntries(names.map((n, i) => [n, (i + 2) * spread]))
      const linear = row.reduce((s, c, i) => s + c.v * (i + 2) * spread, c0.v)
      if (Math.abs(at(f, probe).v - linear) > 1e-9 * Math.max(1, Math.abs(linear))) throw new CalcError('NOT_A_NUMBER', eq.span, { token: 'nonlinear' })
    }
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
    // Parallel planes make every determinant 0 too, so compare how many equations really differ.
    const none = dets.some((d) => !cZero(d)) || rank(A.map((r, i) => [...r, B[i]])) > rank(A)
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
