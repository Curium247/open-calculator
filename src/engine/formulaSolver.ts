import { bin, call, neg, num, unparen, v, walk, type Node, type RelNode } from './ast'
import { CalcError } from './errors'
import { evalExact, evaluate, type Env, type Value } from './evaluate'
import * as X from './exact'
import type { Exact } from './exact'
import { nameLatex, toLatex } from './latex'
import { snap, toRad } from './numeric'
import { compile } from './compile'
import { parse } from './parser'
import { show } from './present'
import { searchRoots } from './roots'
import { solveEquation, polynomial, numericScope } from './solver'
import type { Step } from './steps'
import { simplify, substitute } from './symbolic'

export interface Domain { min?: number; max?: number; integer?: boolean; angle?: boolean; acute?: boolean }
export interface FormulaSolution { value: number; exact: Exact | null }
export interface FormulaResult { solutions: FormulaSolution[]; steps: Step[] }

const count = (n: Node, name: string): number => {
  let c = 0
  walk(n, (x) => { if (x.type === 'var' && x.name === name) c++ })
  return c
}

/** One algebra move: what was done, and the possible right-hand sides afterwards. */
interface Move { key: Step['key']; params?: Record<string, string>; next: Node; sides: Node[] }

const paren = (n: Node): Node => (n.type === 'bin' || n.type === 'neg' ? { type: 'paren', arg: n, closed: true, span: n.span } : n)

/** Undoes the outermost operation around the unknown. */
function invert(t: Node, o: Node, name: string, half: Node, valueOf: (n: Node) => number | null): Move | null {
  const has = (n: Node) => count(n, name) > 0
  const lx = (n: Node) => toLatex(n)
  switch (t.type) {
    case 'paren': case 'pos': return invert(t.arg, o, name, half, valueOf)
    case 'neg': return { key: 'negateBoth', next: t.arg, sides: [neg(paren(o))] }
    case 'abs': return { key: 'takeRootPm', next: t.arg, sides: [o, neg(paren(o))] }
    case 'bin': {
      const inL = has(t.l)
      const c = inL ? t.r : t.l
      const next = inL ? t.l : t.r
      const p = { value: lx(c) }
      switch (t.op) {
        case '+': return { key: 'subtractBoth', params: p, next, sides: [bin('-', o, paren(c))] }
        case '-': return inL ? { key: 'addBoth', params: p, next, sides: [bin('+', o, c)] } : { key: 'isolate', next, sides: [bin('-', c, paren(o))] }
        case '*': return { key: 'divideBoth', params: p, next, sides: [bin('/', o, c)] }
        case '/': return inL ? { key: 'multiplyBoth', params: p, next, sides: [bin('*', paren(o), paren(c))] } : { key: 'reciprocal', next, sides: [bin('/', c, o)] }
        case '^': {
          if (!inL) {
            const b = unparen(c)
            return { key: 'takeLog', next, sides: [b.type === 'var' && b.name === 'e' ? call('ln', o) : bin('/', call('ln', o), call('ln', c))] }
          }
          // The exponent may be written with known letters, as n − 1 is in a₁qⁿ⁻¹.
          const k = valueOf(c)
          if (k === 2) return { key: 'takeRootPm', next, sides: [call('sqrt', o), neg(call('sqrt', o))] }
          if (k !== null && k !== 0 && k % 2 === 0) return { key: 'takeRootPm', next, sides: [call('root', o, c), neg(call('root', o, c))] }
          return { key: 'takeRoot', next, sides: [call('root', o, c)] }
        }
        default: return null
      }
    }
    case 'call': {
      const [a] = t.args
      if (t.args.length > 1 || (t.sub && has(t.sub))) return null
      switch (t.fn) {
        case 'sqrt': return { key: 'squareBoth', next: a, sides: [bin('^', paren(o), num(2))] }
        case 'sin': return { key: 'inverseTrig', next: a, sides: [call('arcsin', o), bin('-', half, call('arcsin', o))] }
        case 'cos': return { key: 'inverseTrig', next: a, sides: [call('arccos', o)] }
        case 'tan': return { key: 'inverseTrig', next: a, sides: [call('arctan', o), bin('+', half, call('arctan', o))] }
        case 'ln': return { key: 'exponentiate', next: a, sides: [bin('^', v('e'), o)] }
        case 'log': return { key: 'exponentiate', next: a, sides: [bin('^', t.sub ?? num(10), o)] }
        default: return null
      }
    }
    default: return null
  }
}

/**
 * Solves a formula for any one of its variables. When the unknown appears once we
 * rearrange symbolically and keep every move as a worked step; otherwise we fall back
 * to the quadratic solver, then to a numeric search inside the variable's domain.
 */
export function solveFormula(equation: string, unknown: string, given: Record<string, string>, domain: Domain, env: Env): FormulaResult {
  const names = new Set([unknown, ...Object.keys(given)])
  const parsed = parse(equation, names)
  if (parsed.node?.type !== 'rel') throw new CalcError('SYNTAX', undefined, { token: equation })
  const eq = parsed.node

  const inner: Env = { ...env, vars: {}, exact: {}, broken: {} }
  const nodes: Record<string, Node> = {}
  for (const [name, src] of Object.entries(given)) {
    const p = parse(src, new Set(Object.keys(env.vars)))
    if (!p.node || p.diagnostics.some((d) => d.severity === 'error')) throw new CalcError('EMPTY', undefined, { name })
    const val: Value = evaluate(p.node, env)
    if (typeof val !== 'number') throw new CalcError('NOT_A_NUMBER', undefined, { token: name })
    inner.vars[name] = val
    const ex = evalExact(p.node, env)
    if (ex) inner.exact[name] = ex
    nodes[name] = p.node
  }

  const steps: Step[] = [{ key: 'formula', latex: toLatex(eq) }]
  const substituted = Object.entries(nodes).reduce<Node>((n, [name, by]) => substitute(n, name, by), eq) as RelNode
  const uName = nameLatex(unknown)
  const half = env.angle === 'RAD' ? v('π') : num(env.angle === 'DEG' ? 180 : 200)
  const occurs = count(eq.l, unknown) + count(eq.r, unknown)
  let found: FormulaSolution[] = []

  /** Largest sensible angle in a triangle, in the current unit. */
  const top = domain.acute ? Math.PI / 2 / toRad[env.angle] : domain.angle ? Math.PI / toRad[env.angle] : null
  const accept = (s: FormulaSolution): boolean => {
    if (!Number.isFinite(s.value)) return false
    const full = top
    const lo = domain.min ?? (full !== null ? 0 : -Infinity)
    const hi = domain.max ?? (full !== null ? full : Infinity)
    if (s.value < lo - 1e-12 * Math.abs(lo) || s.value > hi + 1e-12 * Math.abs(hi) || (full !== null && (s.value <= 1e-12 || s.value >= full - 1e-12))) return false
    if (domain.integer && Math.abs(s.value - Math.round(s.value)) > 1e-7) return false
    try {
      const sides = (value: number): number[] => {
        const at: Env = { ...inner, vars: { ...inner.vars, [unknown]: value } }
        return [evaluate(eq.l, at), evaluate(eq.r, at)] as number[]
      }
      const [l, r] = sides(s.value)
      const off = Math.abs(l - r)
      if (off <= 1e-7 * Math.max(Math.abs(l), Math.abs(r))) return true
      // One side may be 0. A true solution leaves far less than a nearby wrong value does; the size
      // of the numbers says nothing about that, since 0.0000001 can be an answer too.
      const step = Math.abs(s.value) * 0.01 || 0.01
      const around = [s.value - step, s.value + step].map((value) => { try { const [a, b] = sides(value); return Math.abs(a - b) } catch { return NaN } })
      return around.some((d) => off <= 1e-5 * d)
    } catch { return false }
  }
  const push = (s: FormulaSolution) => {
    if (domain.integer) s = { value: Math.round(s.value), exact: X.rational(Math.round(s.value)) }
    if (!found.some((f) => Math.abs(f.value - s.value) <= 1e-9 * Math.abs(s.value))) found.push(s)
  }

  const valueOf = (n: Node): number | null => {
    try { const y = evaluate(n, inner); return typeof y === 'number' ? y : null } catch (e) { if (e instanceof CalcError) return null; throw e }
  }

  let rejected = 0
  let failed: CalcError | null = null
  if (occurs === 1) {
    let [t, sides] = count(eq.l, unknown) ? [unparen(eq.l), [eq.r]] : [unparen(eq.r), [eq.l]]
    const moves: Step[] = []
    let ok = true
    while (!(t.type === 'var' && t.name === unknown)) {
      const outs = sides.map((o) => invert(t, o, unknown, half, valueOf))
      const first = outs[0]
      if (!first) { ok = false; break }
      const nextSides = outs.flatMap((m) => m!.sides.map(simplify))
      t = unparen(first.next)
      sides = nextSides.slice(0, 4)
      // Both ± branches print the same up to sign, so show the first to keep steps short.
      const pm = first.key === 'takeRootPm' ? '\\pm ' : ''
      moves.push({ key: first.key, params: first.params, latex: `${toLatex(t)}=${pm}${toLatex(sides[0])}` })
    }
    if (ok) {
      steps.push(...moves)
      if (Object.keys(nodes).length) {
        const sub = sides.map((s) => Object.entries(nodes).reduce<Node>((n, [name, by]) => substitute(n, name, by), s))
        steps.push({ key: 'substitute', latex: `${uName}=${toLatex(sub[0])}` })
      }
      for (const s of sides) {
        try {
          const val = evaluate(s, inner)
          if (typeof val !== 'number') continue
          const cand = { value: val, exact: evalExact(s, inner) }
          if (accept(cand)) push(cand)
          else rejected++
        } catch (e) {
          if (!(e instanceof CalcError)) throw e
          // (−2)ⁿ = −32 has no logarithm, yet n = 5 solves it: let the scan below have its turn.
          failed ??= new CalcError(e.code, { start: 0, end: 0 }, e.params)
        }
      }
    }
  }

  const sides = [eq.l, eq.r].map((n) => compile(n, env.angle))
  const scope = numericScope(inner)
  const both = (t: number): number[] => { scope[unknown] = t; return sides.map((side) => side(scope)) }
  const [low, high] = [top !== null ? 0 : (domain.min ?? (domain.integer ? 0 : -1000)), top ?? domain.max ?? 1000]

  if (!found.length) {
    if (failed) steps.length = 1
    // When whatever is tried fits, listing a few values would suggest that the others do not.
    // Far ones too: P(X = k) is 0 to the computer for many small k, but not for all.
    const tries = domain.integer ? [0, 1, 2, 3, 4, 5, 6, 10, 30, 100, 200, 300, 500, 1000].map((i) => Math.ceil(low) + i) : Array.from({ length: 12 }, (_, i) => low + ((high - low) * (i + 0.37)) / 12)
    // Beside sides of 5·10¹⁵ a few hundred is nothing: try numbers of that size as well.
    if (!domain.integer && top === null) tries.push(...[0.37, 1.7, 3.1].map((k) => k * Math.max(...Object.values(inner.vars).map((x) => Math.abs(x as number)))))
    const seen = tries.filter((t) => t <= (top ?? domain.max ?? Infinity)).map(both).filter((y) => y.every(Number.isFinite))
    if (seen.length > 3 && seen.every(([l, r]) => Math.abs(l - r) <= 1e-13 * Math.max(Math.abs(l), Math.abs(r)))) {
      steps.push({ key: 'substitute', latex: toLatex(substituted) }, { key: 'identity' })
      return { solutions: [], steps }
    }
  }
  if (!found.length && occurs > 1) {
    steps.push({ key: 'substitute', latex: toLatex(substituted) })
    if (polynomial(bin('-', eq.l, eq.r), unknown, inner)) {
      const r = solveEquation(eq, unknown, inner)
      steps.push(...r.steps.slice(1))
      for (const s of r.solutions) if (typeof s.value === 'number') { if (accept(s as FormulaSolution)) push(s as FormulaSolution); else rejected++ }
    }
  }
  if (!found.length) {
    // Last resort: scan the domain. Integer unknowns (a term number, say) are simply tried in turn.
    const candidates: number[] = []
    if (domain.integer) {
      const close: number[] = []
      for (let k = Math.max(0, Math.ceil(low)); k <= Math.min(5000, domain.max ?? 5000) && candidates.length < 4; k++) {
        const [l, r] = both(k)
        const off = Math.abs(l - r)
        const full = off <= 1e-12 * Math.max(Math.abs(l), Math.abs(r))
        // Whole results are compared digit by digit: 13983817 is not a number of combinations of 6.
        if (!full && (off >= 1e-7 || (Number.isSafeInteger(l) && Number.isSafeInteger(r)))) continue
        if (accept({ value: k, exact: X.rational(k) })) (full ? candidates : close).push(k)
      }
      // A result that was rounded when it was typed is met only nearly; a perfect fit goes first.
      if (!candidates.length) candidates.push(...close.slice(0, 4))
      // Where the algebra broke down, only an isolated answer is one: qⁿ fades, and then every large n seems to fit.
      if (failed && candidates.length === 4) candidates.length = 0
    } else {
      const near = [Math.max(low, -10), Math.min(high, 10)]
      const grid = [[low, high], near].flatMap(([a, b]) => (b > a ? Array.from({ length: 4001 }, (_, i) => a + ((b - a) * i) / 4000) : []))
      candidates.push(...searchRoots((t) => both(t)[0], (t) => both(t)[1], [...new Set(grid)].sort((a, b) => a - b)).roots)
    }
    const hits = candidates.map((c) => snap(c, 1e-9)).filter((c) => accept({ value: c, exact: null }))
    if (hits.length) {
      steps.push({ key: 'numeric' })
      hits.forEach((h) => push({ value: h, exact: Number.isInteger(h) ? X.rational(h) : null }))
    }
  }

  found = found.sort((a, b) => a.value - b.value).slice(0, 6)
  if (domain.angle && found.length === 2) steps.push({ key: 'supplement' })
  if (rejected && found.length) steps.push({ key: 'rejected' })
  if (!found.length && failed) throw failed as CalcError
  if (!found.length) throw new CalcError('NO_SOLUTION', undefined, { name: unknown })
  const unit = top !== null && env.angle === 'DEG' ? '^{\\circ}' : ''
  steps.push({
    key: 'result',
    latex: found.map((s) => {
      const [e, d] = [show(s.value, s.exact, { digits: 8, exact: true }).latex, show(s.value, null, { digits: 6, exact: false }).latex]
      return `${uName.trim()}=${e}${unit}${e !== d && s.exact && !X.isInteger(s.exact) ? `\\approx ${d}${unit}` : ''}`
    }).join('\\;\\lor\\;'),
  })
  return { solutions: found, steps }
}
