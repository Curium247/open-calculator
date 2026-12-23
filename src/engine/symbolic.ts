import { bin, call, neg, num, unparen, v, walk, type Node } from './ast'
import type { AngleMode } from './exact'
import { compile } from './compile'
import { BINDERS, freeVars } from './names'
import { print } from './print'

const isNum = (n: Node, k?: number): boolean => n.type === 'num' && (k === undefined || n.value === k)
const numVal = (n: Node): number | null => {
  const u = unparen(n)
  if (u.type === 'num') return u.value
  if (u.type === 'neg') { const x = numVal(u.arg); return x === null ? null : -x }
  return null
}
const lit = (x: number): Node => (x < 0 ? neg(num(-x)) : num(x))
const depends = (n: Node, x: string): boolean => freeVars(n).has(x)
const equal = (a: Node, b: Node): boolean => print(a) === print(b)

/** The value of a number written with constants only, such as −2/3 or e − 1; null when it has unknowns. */
function plainValue(n: Node, angle: AngleMode): number | null {
  if ([...freeVars(n)].some((name) => name !== 'π' && name !== 'e')) return null
  return compile(n, angle)({ π: Math.PI, e: Math.E })
}

/** Spells percentages out: 10% is 10/100, and x + 10% is x·(1 + 10/100), which is how they are evaluated. */
export function plainPercent(n: Node): Node {
  let found = false
  walk(n, (k) => { if (k.type === 'percent') found = true })
  if (!found) return n
  const go = (m: Node): Node => {
    if (m.type === 'percent') return bin('/', group(go(m.arg)), num(100))
    if (m.type === 'bin') {
      if ((m.op === '+' || m.op === '-') && m.r.type === 'percent') return bin('*', group(go(m.l)), group(bin(m.op, num(1), go(m.r))))
      return { ...m, l: group(go(m.l), m.l), r: group(go(m.r), m.r) }
    }
    if (m.type === 'call') return { ...m, args: m.args.map(go), sub: m.sub && go(m.sub) }
    return 'arg' in m ? { ...m, arg: group(go(m.arg), m.arg) } as Node : m
  }
  return go(n)
}
/** Brackets a rewritten operand, unless nothing changed (`was`) or it needs none. */
const group = (n: Node, was?: Node): Node =>
  n !== was && was?.type !== n.type && (n.type === 'bin' || n.type === 'neg' || n.type === 'pos') ? { type: 'paren', arg: n, closed: true, span: n.span } : n

/** Splits a product into its numeric coefficient and the remaining factors. */
function coef(n: Node): [number, Node | null] {
  const u = unparen(n)
  const k = numVal(u)
  if (k !== null) return [k, null]
  if (u.type === 'neg') { const [c, r] = coef(u.arg); return [-c, r] }
  if (u.type === 'bin' && u.op === '*') {
    const [a, x] = coef(u.l)
    const [b, y] = coef(u.r)
    return [a * b, x && y ? bin('*', x, y) : x ?? y]
  }
  return [1, u]
}
const scale = (k: number, r: Node | null): Node => {
  if (!r) return lit(k)
  if (k === 0) return num(0)
  if (k === 1) return r
  if (k === -1) return neg(r)
  if (r.type === 'bin' && r.op === '/') return simplify(bin('/', scale(k, coef(r.l)[1] ? r.l : lit(numVal(r.l)!)), r.r))
  return k < 0 ? neg(bin('*', num(-k), r, true)) : bin('*', num(k), r, true)
}

/** Flattens a sum into signed terms and merges the ones that print the same. */
function collectTerms(n: Node): Node {
  const terms: { k: number; r: Node | null; key: string }[] = []
  const add = (m: Node, sign: number) => {
    const u = unparen(m)
    if (u.type === 'bin' && (u.op === '+' || u.op === '-')) { add(u.l, sign); add(u.r, u.op === '+' ? sign : -sign); return }
    if (u.type === 'neg') { add(u.arg, -sign); return }
    const [k, r] = coef(u)
    const key = r ? print(r) : ''
    const old = terms.find((t) => t.key === key)
    if (old) old.k = tidy(old.k + sign * k)
    else terms.push({ k: sign * k, r, key })
  }
  add(n, 1)
  const left = terms.filter((t) => t.k !== 0)
  if (!left.length) return num(0)
  return left.slice(1).reduce<Node>((acc, t) => bin(t.k < 0 ? '-' : '+', acc, scale(Math.abs(t.k), t.r)), scale(left[0].k, left[0].r))
}

/** Light algebraic tidy-up: constant folding, identities, and collecting equal terms. */
export function simplify(n: Node): Node {
  switch (n.type) {
    case 'paren': return simplify(n.arg)
    case 'pos': return simplify(n.arg)
    case 'neg': {
      const a = simplify(n.arg)
      if (a.type === 'neg') return a.arg
      return isNum(a, 0) ? a : neg(a)
    }
    case 'call': return { ...n, args: n.args.map(simplify), sub: n.sub && simplify(n.sub) }
    case 'abs': return { ...n, arg: simplify(n.arg) }
    case 'bin': {
      const l = simplify(n.l)
      const r = simplify(n.r)
      const [a, b] = [numVal(l), numVal(r)]
      switch (n.op) {
        case '+': case '-': {
          const s = n.op === '+' ? 1 : -1
          if (a !== null && b !== null) return lit(tidy(a + s * b))
          return collectTerms(bin(n.op, l, r))
        }
        case '*': {
          if (a === 0 || b === 0) return num(0)
          const [ka, ra] = coef(l)
          const [kb, rb] = coef(r)
          const k = tidy(ka * kb)
          if (!ra || !rb) return scale(k, ra ?? rb)
          const [ba, ea] = asPower(ra)
          const [bb, eb] = asPower(rb)
          const ex = numVal(ea)
          const ey = numVal(eb)
          if (equal(ba, bb) && ex !== null && ey !== null) return scale(k, simplify(bin('^', ba, lit(tidy(ex + ey)))))
          if (ra.type === 'bin' && ra.op === '/') return scale(k, simplify(bin('/', bin('*', ra.l, rb), ra.r)))
          if (rb.type === 'bin' && rb.op === '/') return scale(k, simplify(bin('/', bin('*', ra, rb.l), rb.r)))
          return scale(k, bin('*', ra, rb))
        }
        case '/': {
          if (a === 0) return num(0)
          if (b === 1) return l
          // Compound fractions flip: a/(b/c) = ac/b, (a/b)/c = a/(bc).
          if (r.type === 'bin' && r.op === '/') return simplify(bin('/', bin('*', l, r.r), r.l))
          if (l.type === 'bin' && l.op === '/') return simplify(bin('/', l.l, bin('*', l.r, r)))
          if (a !== null && b !== null && Number.isInteger(a / b)) return lit(a / b)
          const [ka, ra] = coef(l)
          const [kb, rb] = coef(r)
          if (ra && rb && equal(ra, rb)) return simplify(bin('/', lit(ka), lit(kb)))
          if (ra && Number.isInteger(ka / kb) && kb !== 1) return simplify(rb ? bin('/', scale(ka / kb, ra), rb) : scale(ka / kb, ra))
          if (ra && rb) {
            const [ba, ea] = asPower(ra)
            const [bb, eb] = asPower(rb)
            const [ex, ey] = [numVal(ea), numVal(eb)]
            if (equal(ba, bb) && ex !== null && ey !== null) return simplify(bin('/', scale(ka, simplify(bin('^', ba, lit(tidy(ex - ey))))), lit(kb)))
          }
          if (ka < 0) return neg(bin('/', scale(-ka, ra), r))
          return bin('/', l, r)
        }
        case '^': {
          if (b === 1) return l
          if (b === 0) return num(1)
          if (a === 1) return num(1)
          if (a !== null && b !== null && Number.isInteger(b) && Math.abs(b) < 20 && Number.isInteger(a ** b)) return lit(a ** b)
          if (b !== null && b < 0) return bin('/', num(1), simplify(bin('^', l, lit(-b))))
          return bin('^', l, r)
        }
        default: return bin(n.op, l, r)
      }
    }
    default: return n
  }
}
const tidy = (x: number): number => Number(x.toPrecision(14))
const asPower = (n: Node): [Node, Node] => (n.type === 'bin' && n.op === '^' ? [unparen(n.l), unparen(n.r)] : [n, num(1)])

export type RuleKey =
  | 'constant' | 'variable' | 'sum' | 'constMul' | 'product' | 'quotient' | 'power' | 'chain' | 'exp' | 'ln' | 'trig' | 'root'
export interface RuleStep { rule: RuleKey; of: Node; result: Node }

/**
 * d/dx with a record of the rules used. In DEG and GRAD the trig rules pick up
 * the π/180 factor, so symbolic and numeric answers always agree.
 */
export function differentiate(f0: Node, x: string, angle: AngleMode = 'RAD', steps: RuleStep[] = []): Node | null {
  const n = plainPercent(f0)
  const k: Node | null = angle === 'RAD' ? null : bin('/', v('π'), num(angle === 'DEG' ? 180 : 200))
  const go = (f: Node): Node | null => {
    const u = unparen(f)
    const log = (rule: RuleKey, res: Node) => { steps.push({ rule, of: u, result: simplify(res) }); return res }
    if (!depends(u, x)) return num(0)
    /** Applies the chain rule around an outer derivative. */
    const chain = (inner: Node, outer: Node, rule: RuleKey): Node | null => {
      const i = unparen(inner)
      if (i.type === 'var') return log(rule, outer)
      const di = go(inner)
      return di && log('chain', bin('*', outer, di))
    }
    switch (u.type) {
      case 'var': return num(1)
      case 'neg': { const d = go(u.arg); return d && neg(d) }
      case 'pos': return go(u.arg)
      case 'abs': return chain(u.arg, bin('/', u.arg, u), 'chain')
      case 'degree': { const d = go(u.arg); return d && { ...u, arg: d } }
      case 'bin': {
        const [f1, g1] = [u.l, u.r]
        switch (u.op) {
          case '+': case '-': {
            const [a, b] = [go(f1), go(g1)]
            return a && b && log('sum', bin(u.op, a, b))
          }
          case '*': {
            if (!depends(f1, x)) { const d = go(g1); return d && log('constMul', bin('*', f1, d)) }
            if (!depends(g1, x)) { const d = go(f1); return d && log('constMul', bin('*', g1, d)) }
            const [a, b] = [go(f1), go(g1)]
            return a && b && log('product', bin('+', bin('*', a, g1), bin('*', f1, b)))
          }
          case '/': {
            if (!depends(g1, x)) { const d = go(f1); return d && log('constMul', bin('/', d, g1)) }
            const [a, b] = [go(f1), go(g1)]
            return a && b && log('quotient', bin('/', bin('-', bin('*', a, g1), bin('*', f1, b)), bin('^', g1, num(2))))
          }
          case '^': {
            if (!depends(g1, x)) return chain(f1, bin('*', g1, bin('^', f1, simplify(bin('-', g1, num(1))))), 'power')
            if (!depends(f1, x)) {
              const base = unparen(f1)
              const isE = base.type === 'var' && base.name === 'e'
              // aˣ = eˣ ˡⁿ ᵃ needs a > 0.
              const size = plainValue(base, angle)
              if (size === 1) return num(0)
              if (size !== null && !(size > 0)) return null
              return chain(g1, isE ? u : bin('*', u, call('ln', f1)), 'exp')
            }
            // f^g = e^(g ln f)
            const inner = go(bin('*', g1, call('ln', f1)))
            return inner && log('exp', bin('*', u, inner))
          }
          default: return null
        }
      }
      case 'call': {
        const [a] = u.args
        const sq = (y: Node) => bin('^', y, num(2))
        const one = num(1)
        const ang = (y: Node) => (k ? bin('*', k, y) : y)
        const inv = (y: Node) => (k ? bin('/', y, k) : y)
        if (u.sub) return depends(u.sub, x) ? null : chain(a, bin('/', one, bin('*', a, call('ln', u.sub))), 'ln')
        switch (u.fn) {
          case 'sin': return chain(a, ang(call('cos', a)), 'trig')
          case 'cos': return chain(a, neg(ang(call('sin', a))), 'trig')
          case 'tan': return chain(a, ang(bin('/', one, sq(call('cos', a)))), 'trig')
          case 'cot': return chain(a, neg(ang(bin('/', one, sq(call('sin', a))))), 'trig')
          case 'sec': return chain(a, ang(bin('*', call('sec', a), call('tan', a))), 'trig')
          case 'csc': return chain(a, neg(ang(bin('*', call('csc', a), call('cot', a)))), 'trig')
          case 'arcsin': return chain(a, inv(bin('/', one, call('sqrt', bin('-', one, sq(a))))), 'trig')
          case 'arccos': return chain(a, neg(inv(bin('/', one, call('sqrt', bin('-', one, sq(a)))))), 'trig')
          case 'arctan': return chain(a, inv(bin('/', one, bin('+', one, sq(a)))), 'trig')
          case 'sinh': return chain(a, call('cosh', a), 'trig')
          case 'cosh': return chain(a, call('sinh', a), 'trig')
          case 'tanh': return chain(a, bin('/', one, sq(call('cosh', a))), 'trig')
          case 'ln': return chain(a, bin('/', one, a), 'ln')
          case 'log': {
            const base = u.args[1] ?? num(10)
            return depends(base, x) ? null : chain(a, bin('/', one, bin('*', a, call('ln', base))), 'ln')
          }
          case 'exp': return chain(a, u, 'exp')
          case 'sqrt': return chain(a, bin('/', one, bin('*', num(2), call('sqrt', a))), 'root')
          case 'cbrt': return chain(a, bin('/', one, bin('*', num(3), sq(call('cbrt', a)))), 'root')
          case 'abs': return chain(a, bin('/', a, u), 'chain')
          default: return null
        }
      }
      default: return null
    }
  }
  const d = go(n)
  return d && simplify(d)
}

/** mx+c → [m, c], when m is free of x. */
export function linear(n: Node, x: string): [Node, Node] | null {
  const m = differentiate(n, x)
  if (!m || depends(m, x) || isNum(m, 0)) return null
  return [m, simplify(substitute(n, x, num(0)))]
}

export function substitute(n: Node, name: string, by: Node): Node {
  const s = (c: Node) => substitute(c, name, by)
  if (n.type === 'call' && Object.hasOwn(BINDERS, n.fn)) {
    // sum(k, k, 1, 5) has a k of its own.
    const { body, variable } = BINDERS[n.fn]
    const own = n.args[variable]?.type === 'var' && n.args[variable].name === name
    return { ...n, args: n.args.map((a, i) => (i === variable || (own && i === body) ? a : s(a))) }
  }
  switch (n.type) {
    case 'var': return n.name === name ? (by.type === 'num' || by.type === 'var' ? by : { type: 'paren', arg: by, closed: true, span: n.span }) : n
    case 'bin': case 'rel': return { ...n, l: s(n.l), r: s(n.r) } as Node
    case 'neg': case 'pos': case 'fact': case 'percent': case 'degree': case 'paren': case 'abs': return { ...n, arg: s(n.arg) }
    case 'call': return { ...n, args: n.args.map(s), sub: n.sub && s(n.sub) }
    case 'tuple': case 'list': return { ...n, items: n.items.map(s) }
    default: return n
  }
}

/** Antiderivatives at school level: sums, constant multiples, powers, and f(mx+c). Null when unsure. */
export function antiderivative(f: Node, x: string, angle: AngleMode = 'RAD'): Node | null {
  return integral(plainPercent(f), x, angle)
}

function integral(n: Node, x: string, angle: AngleMode): Node | null {
  const antiderivative = (m: Node, name: string) => integral(m, name, angle)
  // ∫ sin(x) dx is −cos(x) in radians only; elsewhere the size of a degree comes in.
  const ang = (y: Node) => (angle === 'RAD' ? y : bin('/', bin('*', num(angle === 'DEG' ? 180 : 200), y), v('π')))
  const u = unparen(n)
  const X = v(x)
  if (!depends(u, x)) return isNum(u, 0) ? num(0) : simplify(bin('*', u, X))
  const over = (f: Node, inner: Node): Node | null => {
    const lin = linear(inner, x)
    return lin && simplify(isNum(lin[0], 1) ? f : bin('/', f, lin[0]))
  }
  switch (u.type) {
    case 'var': return bin('/', bin('^', X, num(2)), num(2))
    case 'neg': { const a = antiderivative(u.arg, x); return a && simplify(neg(a)) }
    case 'pos': return antiderivative(u.arg, x)
    case 'bin': {
      const [l, r] = [u.l, u.r]
      if (u.op === '+' || u.op === '-') {
        const [a, b] = [antiderivative(l, x), antiderivative(r, x)]
        return a && b && simplify(bin(u.op, a, b))
      }
      if (u.op === '*') {
        if (!depends(l, x)) { const a = antiderivative(r, x); return a && simplify(bin('*', l, a)) }
        if (!depends(r, x)) { const a = antiderivative(l, x); return a && simplify(bin('*', r, a)) }
        const s = simplify(u)
        return equal(s, u) || (s.type === 'bin' && s.op === '*' && depends(s.l, x) && depends(s.r, x)) ? null : antiderivative(s, x)
      }
      if (u.op === '/') {
        if (!depends(r, x)) { const a = antiderivative(l, x); return a && simplify(bin('/', a, r)) }
        if (!depends(l, x)) {
          const d = unparen(r)
          const [base, e] = asPower(d)
          const k = numVal(e)
          if (k === 1) {
            if (d.type === 'call' && d.fn === 'sqrt') { const a = over(bin('*', num(2), d), d.args[0]); return a && simplify(bin('*', l, a)) }
            const [c, rest] = coef(base)
            const a = rest && over(call('ln', { type: 'abs', arg: rest, span: rest.span }), rest)
            return a && simplify(bin('/', bin('*', l, a), lit(c)))
          }
          if (k !== null) { const a = antiderivative(bin('^', base, lit(-k)), x); return a && simplify(bin('*', l, a)) }
        }
        return null
      }
      if (u.op === '^') {
        const k = numVal(r)
        if (k !== null && k !== -1) return over(bin('/', bin('^', l, lit(tidy(k + 1))), lit(tidy(k + 1))), l)
        if (k === -1) return over(call('ln', { type: 'abs', arg: l, span: l.span }), l)
        const b = unparen(l)
        if (!depends(l, x)) {
          const size = plainValue(b, angle)
          if (size === 1) return X
          if (size !== null && !(size > 0)) return null
          return over(b.type === 'var' && b.name === 'e' ? u : bin('/', u, call('ln', l)), r)
        }
      }
      return null
    }
    case 'call': {
      const [a] = u.args
      switch (u.fn) {
        case 'sin': return over(neg(ang(call('cos', a))), a)
        case 'cos': return over(ang(call('sin', a)), a)
        case 'exp': return over(u, a)
        case 'sqrt': return over(bin('/', bin('*', num(2), bin('^', a, bin('/', num(3), num(2)))), num(3)), a)
        default: return null
      }
    }
    default: return null
  }
}
