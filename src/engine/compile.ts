import { walk, type Node } from './ast'
import type { AngleMode } from './exact'
import { CONST_VALUES, TRIG } from './names'
import * as N from './numeric'

export type Scope = Record<string, number>
export type Compiled = (s: Scope) => number

/**
 * Turns an AST into nested closures for plotting and numeric calculus.
 * Undefined points come back as NaN; explaining them is the evaluator's job.
 * `quick` is for searches, which need thousands of derivatives or integrals and check what they find later.
 */
export function compile(n: Node, angle: AngleMode, quick = false): Compiled {
  const c = (x: Node) => compile(x, angle, quick)
  switch (n.type) {
    case 'num': { const k = n.value; return () => k }
    case 'var': {
      const name = n.name
      if (Object.hasOwn(CONST_VALUES, name)) { const k = CONST_VALUES[name]; return (s) => (Object.hasOwn(s, name) ? s[name] : k) }
      return (s) => { const x = s[name]; return x === undefined ? NaN : x }
    }
    case 'paren': case 'pos': return c(n.arg)
    case 'neg': { const a = c(n.arg); return (s) => -a(s) }
    case 'abs': { const a = c(n.arg); return (s) => Math.abs(a(s)) }
    case 'fact': { const a = c(n.arg); return (s) => N.factorial(a(s)) }
    case 'percent': { const a = c(n.arg); return (s) => a(s) / 100 }
    case 'degree': { const a = c(n.arg); const k = N.toRad.DEG / N.toRad[angle]; return (s) => a(s) * k }
    case 'bin': {
      const l = c(n.l)
      if ((n.op === '+' || n.op === '-') && n.r.type === 'percent') {
        const r = c(n.r)
        const sign = n.op === '+' ? 1 : -1
        return (s) => l(s) * (1 + sign * r(s))
      }
      if (n.op === '^' && n.r.type === 'num' && n.r.value === 2) return (s) => { const x = l(s); return x * x }
      const r = c(n.r)
      switch (n.op) {
        case '+': return (s) => l(s) + r(s)
        case '-': return (s) => l(s) - r(s)
        case '*': return (s) => l(s) * r(s)
        case '/': return (s) => { const d = r(s); return d === 0 ? NaN : l(s) / d }
        case 'mod': return (s) => N.mod(l(s), r(s))
        case '^': return (s) => N.powReal(l(s), r(s), true)
      }
      break
    }
    case 'rel': {
      const [l, r] = [c(n.l), c(n.r)]
      switch (n.op) {
        case '<': return (s) => +(l(s) < r(s))
        case '>': return (s) => +(l(s) > r(s))
        case '<=': return (s) => +(l(s) <= r(s))
        case '>=': return (s) => +(l(s) >= r(s))
        case '!=': return (s) => +(l(s) !== r(s))
        default: return (s) => { const [a, b] = [l(s), r(s)]; return +(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))) }
      }
    }
    case 'chain': { const ps = n.parts.map(c); return (s) => +ps.every((p) => p(s) === 1) }
    case 'call': return compileCall(n.fn, n, angle, c, quick)
    default: return () => NaN
  }
}

/** Nested sums and integrals multiply their work, so one outermost call may evaluate its bodies only this often. */
const BUDGET = 4_000_000
let spent = 0
let nesting = 0
/** Evaluations of calculus bodies so far, by which the solver judges what one more point costs. */
export let work = 0

export const CALCULUS = new Set(['sum', 'prod', 'int', 'deriv', 'lim'])

function compileCall(fn: string, n: Extract<Node, { type: 'call' }>, angle: AngleMode, c: (x: Node) => Compiled, quick: boolean): Compiled {
  if (CALCULUS.has(fn)) {
    const bv = n.args[1]
    if (bv?.type !== 'var') return () => NaN
    const name = bv.name
    const body = c(n.args[0])
    const a = c(n.args[2])
    const b = n.args[3] ? c(n.args[3]) : a
    /** Runs `run` with the bound variable temporarily driven by its callback. */
    const withVar = (s: Scope, run: (f: N.Fn1) => number) => {
      const inner = Object.create(s) as Scope
      if (nesting === 0) spent = 0
      nesting++
      try {
        return run((x) => {
          work++
          if (++spent > BUDGET) return NaN
          inner[name] = x
          return body(inner)
        })
      } finally { nesting-- }
    }
    if (fn === 'int') {
      let inner = false
      walk(n.args[0], (k) => { if (k.type === 'call' && CALCULUS.has(k.fn)) inner = true })
      // Full precision for a single integral. Nested ones multiply its cost, and the outer one
      // cannot settle more finely than the values it is given.
      if (quick) return (s) => withVar(s, (f) => N.integrateQuick(f, a(s), b(s), inner ? 1e-9 : 1e-11))
      return (s) => withVar(s, (f) => N.integrate(f, a(s), b(s), inner ? 1e-9 : nesting > 1 ? 1e-11 : 1e-14, inner || nesting > 1))
    }
    if (fn === 'deriv') {
      // 1/x² falls and rises evenly around 0, but has no slope there.
      const slope = quick ? (f: N.Fn1, x: number) => (Number.isFinite(f(x)) ? N.derivative(f, x) : NaN) : N.derivativeAt
      return (s) => withVar(s, (f) => slope(f, a(s)))
    }
    if (fn === 'lim') {
      // A step suited to radians is so short in degrees that rounding would swallow the answer.
      let turns = false
      walk(n.args[0], (k) => { if (k.type === 'call' && TRIG.has(k.fn)) turns = true })
      const unit = turns ? 1 / N.toRad[angle] : 1
      return (s) => withVar(s, (f) => N.limit(f, a(s), unit, quick ? 12 : undefined))
    }
    return (s) => withVar(s, (f) => {
      const [lo, hi] = [a(s), b(s)]
      if (!Number.isInteger(lo) || !Number.isInteger(hi) || hi - lo > 100_000) return NaN
      let r = fn === 'sum' ? 0 : 1
      let size = 0
      for (let i = lo; i <= hi && !Number.isNaN(r); i++) {
        const t = f(i)
        r = fn === 'sum' ? r + t : r * t
        size += Math.abs(t)
      }
      // Terms that cancel leave rounding dust behind.
      return fn === 'sum' && Number.isFinite(r) && Math.abs(r) <= 1e-15 * size ? 0 : r
    })
  }
  const args = n.args.map(c)
  const [a, b] = args
  const logBase = (x: number, k: number) => (x > 0 && k > 0 && k !== 1 ? (k === 10 ? Math.log10(x) : k === 2 ? Math.log2(x) : Math.log(x) / Math.log(k)) : NaN)
  if (n.sub) { const base = c(n.sub); return (s) => logBase(a(s), base(s)) }
  if (/^(sin|cos|tan|csc|sec|cot|arcsin|arccos|arctan|arccsc|arcsec|arccot)$/.test(fn)) {
    if (angle === 'RAD' && fn === 'sin') return (s) => Math.sin(a(s))
    if (angle === 'RAD' && fn === 'cos') return (s) => Math.cos(a(s))
    const f = N.trigFn(fn, angle)
    return (s) => f(a(s))
  }
  switch (fn) {
    case 'sinh': return (s) => Math.sinh(a(s))
    case 'cosh': return (s) => Math.cosh(a(s))
    case 'tanh': return (s) => Math.tanh(a(s))
    case 'arsinh': return (s) => Math.asinh(a(s))
    case 'arcosh': return (s) => Math.acosh(a(s))
    case 'artanh': return (s) => Math.atanh(a(s))
    case 'ln': return (s) => { const x = a(s); return x > 0 ? Math.log(x) : NaN }
    case 'log': return b ? (s) => logBase(a(s), b(s)) : (s) => { const x = a(s); return x > 0 ? Math.log10(x) : NaN }
    case 'exp': return (s) => Math.exp(a(s))
    case 'sqrt': return (s) => Math.sqrt(a(s))
    case 'cbrt': return (s) => Math.cbrt(a(s))
    case 'root': return (s) => N.realRoot(a(s), b(s))
    case 'abs': return (s) => Math.abs(a(s))
    case 'sign': return (s) => Math.sign(a(s))
    case 'floor': return (s) => Math.floor(a(s))
    case 'ceil': return (s) => Math.ceil(a(s))
    case 'round': return (s) => N.roundTo(a(s), b?.(s))
    case 'nCr': return (s) => N.nCr(a(s), b(s))
    case 'nPr': return (s) => N.nPr(a(s), b(s))
    case 'mod': return (s) => N.mod(a(s), b(s))
    case 'gcd': return (s) => args.map((f) => f(s)).reduce(N.gcd)
    case 'lcm': return (s) => args.map((f) => f(s)).reduce(N.lcm)
    case 'min': return (s) => Math.min(...args.map((f) => f(s)))
    case 'max': return (s) => Math.max(...args.map((f) => f(s)))
    case 'mean': return (s) => args.reduce((t, f) => t + f(s), 0) / args.length
    case 'normpdf': return (s) => N.normalPdf(a(s), b?.(s), args[2]?.(s))
    case 'normcdf': return args.length === 1 ? (s) => N.phi(a(s)) : (s) => N.normalCdf(a(s), b(s), args[2]?.(s), args[3]?.(s))
    case 'binompdf': return (s) => N.binomPdf(a(s), b(s), args[2](s))
    case 'binomcdf': return (s) => N.binomCdf(a(s), b(s), args[2](s))
    case 'piecewise': return (s) => {
      // piecewise(cond, value, cond, value, …, otherwise)
      for (let i = 0; i + 1 < args.length; i += 2) if (args[i](s) === 1) return args[i + 1](s)
      return args.length % 2 ? args[args.length - 1](s) : NaN
    }
    default: return () => NaN
  }
}
