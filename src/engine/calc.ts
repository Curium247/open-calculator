import type { Node, RelNode } from './ast'
import { CalcError, type Diagnostic } from './errors'
import { evalExact, evaluate, type Env, type Value } from './evaluate'
import * as X from './exact'
import type { Exact } from './exact'
import { toLatex } from './latex'
import { freeVars, isConstant } from './names'
import { hasErrors, parse } from './parser'
import { sanityWarnings } from './sanity'
import { solveEquation, solveInequality, type EquationResult } from './solver'
import type { Step } from './steps'
import { antiderivative, differentiate, type RuleStep } from './symbolic'

export type Outcome =
  | { kind: 'empty' }
  | { kind: 'value'; value: Value; exact: Exact | null }
  | { kind: 'assign'; name: string; expr: string; value: Value; exact: Exact | null }
  | { kind: 'equation'; result: EquationResult }
  | { kind: 'inequality'; latex: string; steps: Step[]; unknown: string }
  | { kind: 'truth'; holds: boolean }
  /** y = x² and friends: nothing to compute, but worth plotting. */
  | { kind: 'curve' }
  | { kind: 'error' }

export interface LineResult {
  src: string
  node: Node | null
  tail: string
  outcome: Outcome
  diagnostics: Diagnostic[]
  /** Variables read, for the dependency preview. */
  uses: string[]
}

export const knownNames = (env: Env): Set<string> => new Set([...Object.keys(env.vars), ...Object.keys(env.broken)])

const PLOT_VARS = ['x', 'y', 'θ', 't', 'r']

export function evaluateLine(src: string, env: Env): LineResult {
  const p = parse(src, knownNames(env))
  const base = { src, node: p.node, tail: p.tail ? src.slice(p.tail.start, p.tail.end) : '', uses: p.node ? [...freeVars(p.node)] : [] }
  if (!p.node) return { ...base, outcome: { kind: 'empty' }, diagnostics: p.diagnostics }
  if (hasErrors(p.diagnostics)) return { ...base, outcome: { kind: 'error' }, diagnostics: p.diagnostics }
  const warnings = [...p.diagnostics, ...sanityWarnings(p.node, env.angle, src)]
  const missingSide = p.diagnostics.some((d) => d.code === 'EQ_MISSING_SIDE')
  try {
    if (missingSide) return { ...base, outcome: { kind: 'error' }, diagnostics: warnings }
    return { ...base, outcome: outcomeOf(p.node, src, env), diagnostics: warnings }
  } catch (e) {
    if (!(e instanceof CalcError)) throw e
    return { ...base, outcome: { kind: 'error' }, diagnostics: [e.toDiagnostic(), ...warnings] }
  }
}

function outcomeOf(n: Node, src: string, env: Env): Outcome {
  if (n.type === 'rel') return relation(n, src, env)
  if (n.type === 'chain') {
    const free = [...freeVars(n)].filter((v) => !Object.hasOwn(env.vars, v))
    return free.length ? { kind: 'curve' } : { kind: 'truth', holds: evaluate(n, env) === 1 }
  }
  // x² − 4 on its own, or a point list, is something to draw rather than a mistake.
  const open = [...freeVars(n)].filter((v) => !Object.hasOwn(env.vars, v) && !Object.hasOwn(env.broken, v) && !(v === 'i' && env.complex))
  if ((open.length > 0 && open.every((v) => ['x', 'y', 'θ', 't'].includes(v))) || (open.length === 0 && (n.type === 'tuple' || n.type === 'list'))) return { kind: 'curve' }
  return { kind: 'value', ...compute(n, env) }
}

/** The decimal value and, where there is one, the exact form. A fraction's decimal comes from the fraction. */
function compute(n: Node, env: Env): { value: Value; exact: Exact | null } {
  const value = evaluate(n, env)
  const exact = typeof value === 'number' ? evalExact(n, env) : null
  const f = exact && X.asFraction(exact)
  return { value: f ? f.valueOf() : value, exact }
}

function relation(n: RelNode, src: string, env: Env): Outcome {
  const free = [...freeVars(n)].filter((v) => !(v === 'i' && env.complex))
  const open = free.filter((v) => !Object.hasOwn(env.vars, v) && !Object.hasOwn(env.broken, v))

  if (n.op === '=' && n.l.type === 'var') {
    const name = n.l.name
    // i and Ans mean something of their own; a stored value would quietly shadow them.
    if (isConstant(name) || ['i', 'Ans', 'ans'].includes(name)) throw new CalcError('READONLY_CONSTANT', n.l.span, { name })
    const right = freeVars(n.r)
    if (!right.has(name)) {
      if ([...right].every((v) => Object.hasOwn(env.vars, v) || Object.hasOwn(env.broken, v) || (v === 'i' && env.complex))) {
        return { kind: 'assign', name, expr: src.slice(n.r.span.start, n.r.span.end), ...compute(n.r, env) }
      }
      if (['y', 'r', 'f'].includes(name)) return { kind: 'curve' }
    }
  }
  if (!free.length) return { kind: 'truth', holds: evaluate(n, env) === 1 }

  // Prefer a genuinely unknown letter; if everything has a value, treat x as the unknown.
  const unknown = open.length === 1 ? open[0] : open.length === 0 ? free.find((v) => PLOT_VARS.includes(v)) : undefined
  if (!unknown) {
    if (open.length > 1) {
      if (open.every((v) => PLOT_VARS.includes(v))) return { kind: 'curve' }
      throw new CalcError('TOO_MANY_UNKNOWNS', n.span, { names: open.join(', ') }, open.filter((v) => !PLOT_VARS.includes(v)).slice(0, 3).map((name) => ({ labelKey: 'define', params: { name }, action: { type: 'define', name } })))
    }
    return { kind: 'truth', holds: evaluate(n, env) === 1 }
  }
  if (n.op === '=') {
    const result = solveEquation(n, unknown, env)
    return result.region === undefined ? { kind: 'equation', result } : { kind: 'inequality', latex: result.region, steps: result.steps, unknown }
  }
  const ineq = solveInequality(n, unknown, env)
  return ineq ? { kind: 'inequality', latex: ineq.latex, steps: ineq.steps, unknown } : { kind: 'curve' }
}

/** Worked steps for the hint drawer, when the line has a method worth showing. */
export function hintSteps(line: LineResult, env: Env): Step[] {
  const { outcome: o, node: n } = line
  if (o.kind === 'equation') return o.result.steps
  if (o.kind === 'inequality') return o.steps
  if (n?.type !== 'call' || (n.fn !== 'deriv' && n.fn !== 'int') || n.args[1]?.type !== 'var') return []
  const x = n.args[1].name
  if (n.fn === 'deriv') return derivativeSteps(n.args[0], x, env)
  const F = antiderivative(n.args[0], x, env.angle)
  if (!F || o.kind !== 'value') return []
  return [
    { key: 'antideriv', latex: `F(${x})=${toLatex(F)}` },
    { key: 'newtonLeibniz', latex: `\\int_{${toLatex(n.args[2])}}^{${toLatex(n.args[3])}}f(${x})\\,d${x}=F\\left(${toLatex(n.args[3])}\\right)-F\\left(${toLatex(n.args[2])}\\right)` },
  ]
}

export function derivativeSteps(f: Node, x: string, env: Env): Step[] {
  const rules: RuleStep[] = []
  const d = differentiate(f, x, env.angle, rules)
  if (!d) return []
  return [
    { key: 'start', latex: `f(${x})=${toLatex(f)}` },
    ...rules.slice(0, 12).map((r): Step => ({ key: 'derivRule', params: { rule: r.rule }, latex: `\\frac{d}{d${x}}\\left(${toLatex(r.of)}\\right)=${toLatex(r.result)}` })),
    { key: 'derivResult', latex: `f'(${x})=${toLatex(d)}` },
  ]
}
