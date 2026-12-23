import type { CallNode, Node, Span } from './ast'
import { compile, type Scope } from './compile'
import { CalcError, type QuickFix } from './errors'
import * as X from './exact'
import type { AngleMode, Exact } from './exact'
import { formatNumber } from './format'
import { math } from './mathjs'
import { CONST_VALUES, freeVars, INV_TRIG, TRIG } from './names'
import * as N from './numeric'
import { print } from './print'
import { antiderivative, differentiate } from './symbolic'

export interface Complex { re: number; im: number }
export interface Matrix { rows: number[][] }
export type Value = number | Complex | Matrix

export const isMatrix = (v: Value): v is Matrix => typeof v === 'object' && 'rows' in v
export const isComplex = (v: Value): v is Complex => typeof v === 'object' && 're' in v

export interface Env {
  vars: Record<string, Value>
  /** Exact forms of the same variables, where they exist. */
  exact: Record<string, Exact>
  /** Variables whose own definition failed; using one re-raises its error here. */
  broken: Record<string, CalcError>
  angle: AngleMode
  complex: boolean
}

export const emptyEnv = (over: Partial<Env> = {}): Env => ({ vars: {}, exact: {}, broken: {}, angle: 'DEG', complex: false, ...over })

const COMPLEX_FIX: QuickFix = { labelKey: 'complex', action: { type: 'complex' } }
const toMath = (v: Value) => (isComplex(v) ? math.complex(v.re, v.im) : v)

function fromMath(x: unknown): Value {
  if (typeof x === 'number') return x
  const c = x as Complex
  // Drop imaginary dust so √(−1)² reads as −1.
  const im = Math.abs(c.im) < 1e-14 * Math.max(1, Math.abs(c.re)) ? 0 : c.im
  const re = Math.abs(c.re) < 1e-14 * Math.max(1, Math.abs(im)) ? 0 : c.re
  return im === 0 ? re : { re, im }
}

export function undefinedVar(name: string, span: Span): CalcError {
  const fixes: QuickFix[] = [{ labelKey: 'define', params: { name }, action: { type: 'define', name } }]
  if (name === 'i') fixes.unshift(COMPLEX_FIX)
  if (/^[A-Za-z]{2,5}$/.test(name)) {
    fixes.push({ labelKey: 'insertTimes', params: { left: name[0], right: name.slice(1) }, action: { type: 'replace', start: span.start, end: span.end, text: [...name].join('*') } })
  }
  return new CalcError('UNDEFINED_VAR', span, { name }, fixes)
}

function scopeOf(env: Env): Scope {
  const s = Object.create(null) as Scope
  for (const [k, v] of Object.entries(env.vars)) if (typeof v === 'number') s[k] = v
  return s
}

/** Evaluates to a number, complex number or matrix; throws a CalcError that points at the culprit. */
export function evaluate(n: Node, env: Env): Value {
  const ev = (x: Node) => evaluate(x, env)
  const real = (x: Node): number => {
    const v = ev(x)
    if (typeof v !== 'number') throw new CalcError(isMatrix(v) ? 'MATRIX_TYPE' : 'NOT_A_NUMBER', x.span, { token: print(x) })
    return v
  }
  switch (n.type) {
    case 'num':
      if (!Number.isFinite(n.value)) throw new CalcError('OVERFLOW', n.span)
      return n.value
    case 'hole': throw new CalcError('MISSING_OPERAND', n.span, { token: '' })
    case 'slot': throw new CalcError('EMPTY_SLOT', n.span, { name: n.name || '□' }, [{ labelKey: 'fillSlot', params: { name: n.name || '□' }, action: { type: 'replace', start: n.span.start, end: n.span.end, text: '1' } }])
    case 'var': {
      if (Object.hasOwn(env.vars, n.name)) return env.vars[n.name]
      if (Object.hasOwn(env.broken, n.name)) {
        const e = env.broken[n.name]
        throw new CalcError(e.code, n.span, { ...e.params, via: n.name }, e.fixes.filter((f) => f.action.type !== 'replace'))
      }
      if (Object.hasOwn(CONST_VALUES, n.name)) return CONST_VALUES[n.name]
      if (n.name === 'i' && env.complex) return { re: 0, im: 1 }
      throw undefinedVar(n.name, n.span)
    }
    case 'paren': case 'pos': return ev(n.arg)
    case 'neg': {
      const a = ev(n.arg)
      return isMatrix(a) ? { rows: a.rows.map((r) => r.map((x) => -x)) } : isComplex(a) ? { re: -a.re, im: -a.im } : -a
    }
    case 'abs': {
      const a = ev(n.arg)
      return isMatrix(a) ? det(a, n.span) : isComplex(a) ? Math.hypot(a.re, a.im) : Math.abs(a)
    }
    case 'percent': return real(n.arg) / 100
    case 'degree': return (real(n.arg) * N.toRad.DEG) / N.toRad[env.angle]
    case 'fact': {
      const a = real(n.arg)
      if (!Number.isInteger(a) || a < 0) throw new CalcError('FACTORIAL_DOMAIN', n.arg.span, { value: formatNumber(a, 6) })
      if (a > 170) throw new CalcError('OVERFLOW', n.span)
      return N.factorial(a)
    }
    case 'bin': return binary(n, env)
    case 'call': return callFn(n, env)
    case 'matrix': return { rows: n.rows.map((r) => r.map(real)) }
    case 'rel': case 'chain': return compile(n, env.angle)(scopeOf(env))
    case 'tuple': case 'list': throw new CalcError('SYNTAX', n.span, { token: ',' })
  }
}

function binary(n: Extract<Node, { type: 'bin' }>, env: Env): Value {
  const l = evaluate(n.l, env)
  const r = evaluate(n.r, env)
  if (isMatrix(l) || isMatrix(r)) return matrixOp(n, l, r)

  if ((n.op === '+' || n.op === '-') && n.r.type === 'percent' && typeof l === 'number' && typeof r === 'number') {
    return l * (n.op === '+' ? 1 + r : 1 - r)
  }
  if (n.op === '/' && (r === 0 || (isComplex(r) && r.re === 0 && r.im === 0))) {
    throw new CalcError('DIV_ZERO', { start: n.opSpan.start, end: n.r.span.end || n.opSpan.end }, { den: print(n.r) })
  }
  if (isComplex(l) || isComplex(r)) {
    const [a, b] = [toMath(l), toMath(r)] as never as [Complex, Complex]
    switch (n.op) {
      case '+': return fromMath(math.add(a as never, b as never))
      case '-': return fromMath(math.subtract(a as never, b as never))
      case '*': return fromMath(math.multiply(a as never, b as never))
      case '/': return fromMath(math.divide(a as never, b as never))
      case '^': return fromMath(intPow(l, r) ?? math.pow(a as never, b as never))
      case 'mod': throw new CalcError('NOT_A_NUMBER', n.span, { token: print(n) })
    }
  }
  switch (n.op) {
    case '+': return finite(l + r, l, r, n.span)
    case '-': return finite(l - r, l, r, n.span)
    case '*': return finite(l * r, l, r, n.span)
    case '/': return finite(l / r, l, r, n.span)
    case 'mod':
      if (r === 0) throw new CalcError('DIV_ZERO', n.r.span, { den: print(n.r) })
      return N.mod(l, r)
    case '^': {
      if (l === 0 && r === 0) throw new CalcError('POWER_UNDEFINED', n.span)
      if (l === 0 && r < 0) throw new CalcError('DIV_ZERO', n.span, { den: `${print(n.l)}^${formatNumber(-r)}` })
      const q = l < 0 && !Number.isInteger(r) ? X.asFraction(evalExact(n.r, env) ?? X.PI_EXACT) : null
      const odd = q !== null && q.d % 2n === 1n
      const y = N.powReal(l, r, odd)
      if (Number.isNaN(y)) {
        if (env.complex) return fromMath(math.pow(math.complex(l, 0), r))
        throw new CalcError('NEG_ROOT', n.span, { value: formatNumber(l, 6) }, [COMPLEX_FIX])
      }
      return finite(y, l, r, n.span)
    }
  }
}

/** Repeated multiplication keeps (1+i)^8 exactly 16. */
function intPow(l: Value, r: Value): unknown {
  if (typeof r !== 'number' || !Number.isInteger(r) || Math.abs(r) > 64 || !isComplex(l)) return null
  let [re, im] = [1, 0]
  for (let i = 0; i < Math.abs(r); i++) [re, im] = [re * l.re - im * l.im, re * l.im + im * l.re]
  if (r < 0) { const d = re * re + im * im; [re, im] = [re / d, -im / d] }
  return { re, im }
}

function finite(y: number, a: number, b: number, span: Span): number {
  if (Number.isNaN(y)) throw new CalcError('NOT_A_NUMBER', span, { token: '∞' })
  if (!Number.isFinite(y) && Number.isFinite(a) && Number.isFinite(b)) throw new CalcError('OVERFLOW', span)
  return y
}

const dims = (m: Matrix) => `${m.rows.length}×${m.rows[0].length}`

function det(m: Matrix, span: Span): number {
  if (m.rows.length !== m.rows[0].length) throw new CalcError('MATRIX_DIM', span, { detail: dims(m) })
  return N.snap(math.det(m.rows), 1e-12)
}

function matrixOp(n: Extract<Node, { type: 'bin' }>, l: Value, r: Value): Matrix {
  const bad = (detail: string) => new CalcError('MATRIX_DIM', n.span, { detail })
  if (isComplex(l) || isComplex(r)) throw new CalcError('MATRIX_TYPE', n.span, { token: print(n) })
  if (n.op === '+' || n.op === '-') {
    if (typeof l === 'number' || typeof r === 'number') throw new CalcError('MATRIX_TYPE', n.span, { token: print(n) })
    if (dims(l) !== dims(r)) throw bad(`${dims(l)} ${n.op} ${dims(r)}`)
    const s = n.op === '+' ? 1 : -1
    return { rows: l.rows.map((row, i) => row.map((x, j) => x + s * r.rows[i][j])) }
  }
  if (n.op === '*') {
    if (typeof l === 'number') return { rows: (r as Matrix).rows.map((row) => row.map((x) => x * l)) }
    if (typeof r === 'number') return { rows: l.rows.map((row) => row.map((x) => x * r)) }
    if (l.rows[0].length !== r.rows.length) throw bad(`${dims(l)} · ${dims(r)}`)
    return { rows: math.multiply(l.rows, r.rows) as number[][] }
  }
  if (n.op === '/' && typeof r === 'number' && isMatrix(l)) {
    if (r === 0) throw new CalcError('DIV_ZERO', n.opSpan, { den: '0' })
    return { rows: l.rows.map((row) => row.map((x) => x / r)) }
  }
  if (n.op === '^' && isMatrix(l) && typeof r === 'number' && Number.isInteger(r) && Math.abs(r) <= 50) {
    if (l.rows.length !== l.rows[0].length) throw bad(dims(l))
    if (r < 0 && Math.abs(det(l, n.span)) < 1e-12) throw new CalcError('MATRIX_SINGULAR', n.l.span)
    const base = r < 0 ? (math.inv(l.rows) as number[][]) : l.rows
    let out = l.rows.map((_, i) => l.rows.map((__, j) => +(i === j)))
    for (let i = 0; i < Math.abs(r); i++) out = math.multiply(out, base) as number[][]
    return { rows: out }
  }
  throw new CalcError('MATRIX_TYPE', n.span, { token: print(n) })
}

function callFn(n: CallNode, env: Env): Value {
  const { fn, args } = n
  if (['sum', 'prod', 'int', 'deriv', 'lim'].includes(fn)) return calculus(n, env)

  if (fn === 'piecewise') {
    for (let i = 0; i + 1 < args.length; i += 2) if (evaluate(args[i], env) === 1) return evaluate(args[i + 1], env)
    if (args.length % 2) return evaluate(args[args.length - 1], env)
    throw new CalcError('NOT_A_NUMBER', n.span, { token: fn })
  }

  const vals = args.map((a) => evaluate(a, env))
  const [a] = vals
  const first = args[0].span

  if (['det', 'inv', 'transpose'].includes(fn)) {
    if (!isMatrix(a)) throw new CalcError('MATRIX_TYPE', first, { token: print(args[0]) })
    if (fn === 'transpose') return { rows: a.rows[0].map((_, j) => a.rows.map((r) => r[j])) }
    const d = det(a, first)
    if (fn === 'det') return d
    if (Math.abs(d) < 1e-12) throw new CalcError('MATRIX_SINGULAR', first)
    return { rows: (math.inv(a.rows) as number[][]).map((r) => r.map((x) => N.snap(x, 1e-13))) }
  }
  if (vals.some(isMatrix)) throw new CalcError('MATRIX_TYPE', n.span, { token: print(n) })

  switch (fn) {
    case 're': return isComplex(a) ? a.re : a
    case 'im': return isComplex(a) ? a.im : 0
    case 'conj': return isComplex(a) ? { re: a.re, im: -a.im } : a
    case 'arg': return isComplex(a) ? Math.atan2(a.im, a.re) / N.toRad[env.angle] : (a as number) < 0 ? Math.PI / N.toRad[env.angle] : 0
    case 'cis': if (typeof a === 'number') return fromMath({ re: N.cosIn(a, env.angle), im: N.sinIn(a, env.angle) })
  }
  if (vals.some(isComplex)) return complexFn(n, vals, env)

  const x = a as number
  const out = realFn(n, vals as number[], env)
  if (typeof out === 'number' && !Number.isFinite(out) && vals.every((v) => Number.isFinite(v as number))) throw new CalcError('OVERFLOW', n.span)
  if (typeof out === 'number' && Number.isNaN(out)) throw new CalcError('NOT_A_NUMBER', n.span, { token: formatNumber(x, 6) })
  return out
}

function realFn(n: CallNode, v: number[], env: Env): Value {
  const { fn, args } = n
  const [a, b] = v
  const span = args[0].span
  const value = { value: formatNumber(a, 6), fn }
  const viaComplex = (f: () => unknown, err: CalcError): Value => {
    if (env.complex) return fromMath(f())
    throw err
  }
  const z = () => math.complex(a, 0)
  const angleOut = (w: unknown): unknown => {
    const c = w as Complex
    return { re: c.re / N.toRad[env.angle], im: c.im / N.toRad[env.angle] }
  }

  if (TRIG.has(fn)) {
    const y = N.trigNum(fn, a, env.angle)
    if (Number.isNaN(y)) throw new CalcError('TRIG_UNDEFINED', n.span, value)
    return y
  }
  if (INV_TRIG.has(fn)) {
    const y = N.trigNum(fn, a, env.angle)
    if (!Number.isNaN(y)) return y
    const err = new CalcError('INV_TRIG_DOMAIN', span, { ...value, range: /sec|csc/.test(fn) ? '|x| ≥ 1' : '−1 ≤ x ≤ 1' }, [COMPLEX_FIX])
    if (fn === 'arcsin') return viaComplex(() => angleOut(math.asin(z() as never)), err)
    if (fn === 'arccos') return viaComplex(() => angleOut(math.acos(z() as never)), err)
    throw err
  }
  switch (fn) {
    case 'ln': case 'log': {
      const baseNode = n.sub ?? args[1]
      const base = fn === 'ln' ? Math.E : n.sub ? evaluate(n.sub, env) : (b ?? 10)
      if (typeof base !== 'number' || base <= 0 || base === 1) throw new CalcError('LOG_BASE', baseNode?.span ?? n.span, { value: typeof base === 'number' ? formatNumber(base, 6) : '' })
      if (a === 0) throw new CalcError('LOG_DOMAIN', span, value)
      if (a < 0) return viaComplex(() => math.divide(math.log(z() as never) as never, Math.log(base) as never), new CalcError('LOG_DOMAIN', span, value, [COMPLEX_FIX]))
      if (fn === 'ln') return Math.log(a)
      return base === 10 ? Math.log10(a) : base === 2 ? Math.log2(a) : N.snap(Math.log(a) / Math.log(base), 1e-15)
    }
    case 'sqrt':
      if (a < 0) return viaComplex(() => math.sqrt(z() as never), new CalcError('NEG_ROOT', span, value, [COMPLEX_FIX]))
      return Math.sqrt(a)
    case 'root': {
      const y = N.realRoot(a, b)
      if (Number.isNaN(y)) return viaComplex(() => math.pow(z(), 1 / b), new CalcError(b === 0 ? 'DIV_ZERO' : 'NEG_ROOT', b === 0 ? args[1].span : span, { ...value, den: '0' }, b === 0 ? [] : [COMPLEX_FIX]))
      return y
    }
    case 'nCr': case 'nPr':
      if (![a, b].every((k) => Number.isInteger(k) && k >= 0) || b > a) throw new CalcError('COMB_DOMAIN', n.span, { n: formatNumber(a, 6), k: formatNumber(b, 6) })
      return fn === 'nCr' ? N.nCr(a, b) : N.nPr(a, b)
    case 'mod':
      if (b === 0) throw new CalcError('DIV_ZERO', args[1].span, { den: '0' })
      return N.mod(a, b)
    case 'arcosh': if (a < 1) throw new CalcError('INV_TRIG_DOMAIN', span, { ...value, range: 'x ≥ 1' }); break
    case 'artanh': if (Math.abs(a) >= 1) throw new CalcError('INV_TRIG_DOMAIN', span, { ...value, range: '−1 < x < 1' }); break
  }
  const names = args.map((_, i) => `_${i}`)
  const node: CallNode = { ...n, args: names.map((name) => ({ type: 'var', name, span })) }
  return compile(node, env.angle)(Object.fromEntries(names.map((k, i) => [k, v[i]])))
}

function complexFn(n: CallNode, vals: Value[], env: Env): Value {
  const bad = new CalcError('NOT_A_NUMBER', n.span, { token: print(n) })
  const z = toMath(vals[0]) as never
  const k = N.toRad[env.angle]
  const turned = () => math.multiply(z, k as never) as never
  const back = (w: unknown) => fromMath(math.divide(w as never, k as never))
  switch (n.fn) {
    case 'abs': return math.abs(z) as unknown as number
    case 'sqrt': return fromMath(math.sqrt(z))
    case 'exp': return fromMath(math.exp(z))
    case 'ln': return fromMath(math.log(z))
    case 'log': return fromMath(math.divide(math.log(z) as never, Math.log(n.sub ? (evaluate(n.sub, env) as number) : 10) as never))
    case 'sin': return fromMath(math.sin(turned()))
    case 'cos': return fromMath(math.cos(turned()))
    case 'tan': return fromMath(math.tan(turned()))
    case 'arcsin': return back(math.asin(z))
    case 'arccos': return back(math.acos(z))
    case 'arctan': return back(math.atan(z))
    case 'sinh': return fromMath(math.sinh(z))
    case 'cosh': return fromMath(math.cosh(z))
    case 'tanh': return fromMath(math.tanh(z))
    case 'root': if (typeof vals[1] === 'number' && vals[1] !== 0) return fromMath(math.pow(z, (1 / vals[1]) as never)); throw bad
    case 'round': { const c = vals[0] as Complex; return fromMath({ re: Math.round(c.re), im: Math.round(c.im) }) }
    default: throw bad
  }
}

function calculus(n: CallNode, env: Env): number {
  const { fn, args } = n
  const bv = args[1]
  if (bv.type !== 'var' || Object.hasOwn(CONST_VALUES, bv.name)) throw new CalcError('BAD_BINDER', bv.span, { fn })
  // Surface undefined names in the body before going numeric, where they would just be NaN.
  const free = freeVars(args[0])
  free.delete(bv.name)
  for (const name of free) if (typeof env.vars[name] !== 'number') findVar(args[0], name, env)
  const at = args.slice(2).map((a) => {
    const v = evaluate(a, env)
    if (typeof v !== 'number') throw new CalcError('NOT_A_NUMBER', a.span, { token: print(a) })
    return v
  })
  if ((fn === 'sum' || fn === 'prod') && (!at.every(Number.isInteger) || at[1] - at[0] > 100_000)) {
    throw new CalcError('NO_CONVERGE', n.span, { fn })
  }
  const scope = scopeOf(env)
  if (fn === 'deriv') {
    const d = differentiate(args[0], bv.name, env.angle)
    if (d) {
      const y = compile(d, env.angle)({ ...scope, [bv.name]: at[0] })
      if (Number.isFinite(y)) return y
    }
  }
  const y = compile(n, env.angle)(scope)
  if (Number.isNaN(y)) throw new CalcError('NO_CONVERGE', n.span, { fn })
  return N.snap(y, 1e-13)
}

function findVar(n: Node, name: string, env: Env): never {
  let span = n.span
  const visit = (x: Node) => {
    if (x.type === 'var' && x.name === name) span = x.span
    for (const c of 'args' in x ? x.args : 'arg' in x ? [x.arg] : 'l' in x ? [x.l, x.r] : []) visit(c)
  }
  visit(n)
  evaluate({ type: 'var', name, span }, env)
  throw new CalcError('NOT_A_NUMBER', span, { token: name })
}

// ----------------------------------------------------------------- exact pass

/** Same tree, exact arithmetic. Null means "no tidy exact form", never "error". */
export function evalExact(n: Node, env: Env): Exact | null {
  const ev = (x: Node) => evalExact(x, env)
  switch (n.type) {
    case 'num': return X.fromLiteral(n.raw)
    case 'var':
      if (Object.hasOwn(env.vars, n.name)) return env.exact[n.name] ?? null
      return n.name === 'π' ? X.PI_EXACT : n.name === 'e' ? X.E_EXACT : n.name === 'φ' ? X.div(X.add(X.rational(1), X.sqrt(X.rational(5))!)!, X.rational(2)) : null
    case 'paren': case 'pos': return ev(n.arg)
    case 'neg': { const a = ev(n.arg); return a && X.negate(a) }
    case 'abs': { const a = ev(n.arg); return a && (X.toNumber(a) < 0 ? X.negate(a) : a) }
    case 'percent': { const a = ev(n.arg); return a && X.div(a, X.rational(100)) }
    case 'degree': {
      const a = ev(n.arg)
      if (!a || env.angle === 'DEG') return a
      return X.mul(a, env.angle === 'RAD' ? X.div(X.PI_EXACT, X.rational(180))! : X.rational(10, 9))
    }
    case 'fact': {
      const a = ev(n.arg)
      const k = a && X.asInteger(a)
      if (k === null || k < 0 || k > 30) return null
      let r = 1n
      for (let i = 2n; i <= BigInt(k); i++) r *= i
      return X.rational(r)
    }
    case 'bin': {
      const [l, r] = [ev(n.l), ev(n.r)]
      if (!l || !r) return null
      if ((n.op === '+' || n.op === '-') && n.r.type === 'percent') {
        const f = n.op === '+' ? X.add(X.rational(1), r) : X.sub(X.rational(1), r)
        return f && X.mul(l, f)
      }
      switch (n.op) {
        case '+': return X.add(l, r)
        case '-': return X.sub(l, r)
        case '*': return X.mul(l, r)
        case '/': return X.div(l, r)
        case '^': return X.pow(l, r)
        case 'mod': {
          const [p, q] = [X.asFraction(l), X.asFraction(r)]
          return p && q && q.n ? X.fromFraction(p.sub(q.mul(p.div(q).floor()))) : null
        }
      }
      return null
    }
    case 'call': return exactCall(n, env)
    default: return null
  }
}

function exactCall(n: CallNode, env: Env): Exact | null {
  const { fn, args } = n
  if (fn === 'deriv' || fn === 'int') {
    const bv = args[1]
    if (bv.type !== 'var') return null
    const at = args.slice(2).map((a) => evalExact(a, env))
    if (at.some((a) => !a)) return null
    const f = fn === 'deriv' ? differentiate(args[0], bv.name, env.angle) : env.angle === 'RAD' || !/sin|cos/.test(print(args[0])) ? antiderivative(args[0], bv.name) : null
    if (!f) return null
    const val = (p: Exact) => evalExact(f, { ...env, vars: { ...env.vars, [bv.name]: X.toNumber(p) }, exact: { ...env.exact, [bv.name]: p } })
    if (fn === 'deriv') return val(at[0]!)
    const [lo, hi] = [val(at[0]!), val(at[1]!)]
    return lo && hi && X.sub(hi, lo)
  }
  if (fn === 'sum' || fn === 'prod') {
    const bv = args[1]
    const [lo, hi] = [evalExact(args[2], env), evalExact(args[3], env)].map((x) => x && X.asInteger(x))
    if (bv.type !== 'var' || lo === null || hi === null || hi - lo > 300) return null
    let acc: Exact | null = X.rational(fn === 'sum' ? 0 : 1)
    for (let i = lo; i <= hi && acc; i++) {
      const t = evalExact(args[0], { ...env, vars: { ...env.vars, [bv.name]: i }, exact: { ...env.exact, [bv.name]: X.rational(i) } })
      acc = t && (fn === 'sum' ? X.add(acc, t) : X.mul(acc, t))
    }
    return acc
  }
  if (fn === 'lim' || fn === 'piecewise') return null

  const xs = args.map((a) => evalExact(a, env))
  if (xs.some((x) => !x)) return null
  const [a, b] = xs as Exact[]
  if (TRIG.has(fn)) return X.trig(fn, a, env.angle)
  if (INV_TRIG.has(fn)) return X.invTrig(fn, a, env.angle)
  switch (fn) {
    case 'sqrt': return X.sqrt(a)
    case 'cbrt': return X.root(a, 3)
    case 'root': { const k = X.asInteger(b); return k ? X.root(a, k) : null }
    case 'exp': return X.pow(X.E_EXACT, a)
    case 'abs': return X.toNumber(a) < 0 ? X.negate(a) : a
    case 'ln': {
      const [t] = a.terms
      return a.terms.length === 1 && t.r === 1n && t.p === 0 && t.q.n === 1n && t.q.d === 1n && t.q.s > 0n ? X.rational(t.k) : null
    }
    case 'log': {
      const base = n.sub ? evalExact(n.sub, env) : (b ?? X.rational(10))
      const val = X.asFraction(a)
      const bf = base && X.asFraction(base)
      if (!val || !bf || val.s <= 0n || bf.s <= 0n) return null
      const guess = Math.log(val.valueOf()) / Math.log(bf.valueOf())
      for (const d of [1, 2, 3, 4, 6]) {
        const k = Math.round(guess * d)
        if (Math.abs(guess * d - k) > 1e-9 || Math.abs(k) > 100) continue
        const p = X.pow(X.fromFraction(bf), X.rational(k, d))
        const f = p && X.asFraction(p)
        if (f && f.equals(val)) return X.rational(k, d)
      }
      return null
    }
    case 'floor': case 'ceil': case 'round': case 'sign': case 'nCr': case 'nPr': case 'gcd': case 'lcm': case 'min': case 'max': case 'mod': {
      const fr = (xs as Exact[]).map(X.asFraction)
      if (fr.some((f) => !f) || args.length > 9) return null
      if (fn === 'min' || fn === 'max') return X.fromFraction(fr.reduce((p, q) => (p!.compare(q!) * (fn === 'min' ? 1 : -1) <= 0 ? p : q))!)
      const y = compile(n, env.angle)(scopeOf(env))
      return Number.isSafeInteger(y) ? X.rational(y) : null
    }
    case 'mean': {
      let s: Exact | null = X.ZERO
      for (const x of xs as Exact[]) s = s && X.add(s, x)
      return s && X.div(s, X.rational(xs.length))
    }
    default: return null
  }
}
