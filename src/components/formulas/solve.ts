import type { Formula, FormulaVar } from '@/data/bagrutFormulas'
import { walk, type Node, type RelNode } from '@/engine/ast'
import { CalcError, type ErrorCode } from '@/engine/errors'
import { evalExact, evaluate, type Env } from '@/engine/evaluate'
import { rational, type AngleMode } from '@/engine/exact'
import { solveFormula, type FormulaResult } from '@/engine/formulaSolver'
import { nameLatex, toLatex } from '@/engine/latex'
import { freeVars } from '@/engine/names'
import { parse } from '@/engine/parser'
import { show } from '@/engine/present'
import { substitute } from '@/engine/symbolic'
import type { Step } from '@/engine/steps'
import { roundingOf, wholeSolutions, type Rounding } from './integer'
import { numberText } from './number'
import { balance, type Balance } from './weigh'

/** A typed value that the quantity can never have, such as a side of −3 or a probability of 1.4. */
export interface BadGiven { kind: 'bad'; name: string; need: 'nonzero' | 'above' | 'atLeast' | 'between' | 'inside' | 'whole'; min: string; max: string }
export type Answer = { kind: 'solved'; result: FormulaResult } | { kind: 'any' } | BadGiven

const HALF: Record<AngleMode, number> = { DEG: 180, RAD: Math.PI, GRAD: 200 }

function limits(v: FormulaVar, angle: AngleMode): { min: number; max: number; open: boolean } {
  if (v.angle || v.acute) return { min: 0, max: HALF[angle] / (v.acute ? 2 : 1), open: !v.flat }
  return { min: v.min ?? -Infinity, max: v.max ?? Infinity, open: !!v.open }
}

function checkGiven(v: FormulaVar, x: number, angle: AngleMode): BadGiven | null {
  const { min, max, open } = limits(v, angle)
  if (v.nonzero && x === 0) return { kind: 'bad', name: v.name, need: 'nonzero', min: '0', max: '' }
  const low = open ? x <= min : x < min
  const high = open ? x >= max : x > max
  const whole = !v.integer || Number.isInteger(x)
  if (whole && !low && !high) return null
  const text = (n: number) => (n === Math.PI ? 'π' : n === Math.PI / 2 ? 'π/2' : String(n))
  const need = v.integer ? 'whole' : Number.isFinite(max) ? (open ? 'inside' : 'between') : open ? 'above' : 'atLeast'
  return { kind: 'bad', name: v.name, need, min: text(min), max: text(max) }
}

/** Reads one typed value; reports what is actually wrong with it. */
function readGiven(name: string, text: string, env: Env): { src: string; value: number; rounding: Rounding } {
  const src = numberText(text)
  const p = parse(src, new Set(Object.keys(env.vars)))
  const bad = p.diagnostics.find((d) => d.severity === 'error')
  if (bad) throw new CalcError(bad.code as ErrorCode, bad.span, bad.params)
  if (!p.node) throw new CalcError('EMPTY', undefined, { name })
  if (p.node.type === 'rel' || p.node.type === 'chain') throw new CalcError('SYNTAX', undefined, { token: src })
  const value = evaluate(p.node, env)
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new CalcError('NOT_A_NUMBER', undefined, { token: src })
  return { src, value, rounding: roundingOf(src, value, freeVars(p.node).size > 0) }
}

const same = (p: Balance | null, tolerance: number) => !!p && Math.abs(p.l - p.r) <= tolerance * Math.max(Math.abs(p.l), Math.abs(p.r))

/** Functions that take the same time for every argument. */
const QUICK = new Set(['sqrt', 'cbrt', 'root', 'abs', 'ln', 'log', 'log2', 'exp', 'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan'])

/** nCr multiplies its way up step by step, so a slip such as k = 10^11 would hang the page. From about 1100 steps on the result is too large anyway. */
function refuseEndlessChoices(eq: RelNode, values: Record<string, number>, env: Env): void {
  walk(eq, (x) => {
    if (x.type !== 'call' || x.fn !== 'nCr') return
    let n: unknown, k: unknown
    try { [n, k] = x.args.map((a) => evaluate(a, { ...env, vars: values, exact: {}, broken: {} })) } catch { return }
    if (typeof n === 'number' && typeof k === 'number' && Math.min(k, n - k) > 1100) throw new CalcError('OVERFLOW')
  })
}

/** Both sides for values of the unknown spread over all it may be. */
function probe(eq: RelNode, v: FormulaVar, values: Record<string, number>, wholes: number[], env: Env): (Balance | null)[] {
  const { min, max } = limits(v, env.angle)
  // The very large and very small ones tell a coefficient of 0 from one that is merely tiny. Functions
  // that count up to their argument, such as nCr or a sum, would never finish with the large one.
  let counts = false
  walk(eq, (n) => { if (n.type === 'fact' || (n.type === 'call' && !QUICK.has(n.fn))) counts = true })
  const large = counts ? [] : [v.integer ? 1e15 : 1e150]
  const upTo = wholes.filter((x) => x > min).flatMap((x) => [x, x - 1, ...(counts && x > 2000 ? [] : [Math.ceil((min + x) / 2)])])
  const at = v.integer ? [min, min + 1, min + 4, min + 9, ...upTo, ...large] : Number.isFinite(max) ? [0.13, 0.47, 0.81].map((k) => min + k * (max - min)) : [1e-150, 1.37, 47.1, 1290, ...large]
  return at.map((x) => balance(eq, v.name, x, values, env))
}

/** 0·x = 0: every value fits. Never concluded from a side that is 0 only for lack of digits. */
const everyValueFits = (at: (Balance | null)[]) => at.every((p) => p && !p.lost && same(p, 1e-13))
/** 0·x = 1: the unknown has no say, and no value fits. */
const noValueFits = (at: (Balance | null)[]) => at.every((p) => p && !p.lost && p.l === at[0]!.l && p.r === at[0]!.r && p.l !== p.r)

/**
 * The angle 0, 90° or 180° when the equation holds there. Rounding hides these from the solver: with
 * |u| = |v| = √13 the cosine comes out a hair above or below 1, so it finds nothing, or 0.000001°.
 */
function landmark(eq: RelNode, v: FormulaVar, values: Record<string, number>, env: Env, tolerance = 1e-14): number | null {
  if (!v.angle) return null
  const half = HALF[env.angle]
  return [half / 2, ...(v.flat ? [0, half] : [])].find((x) => same(balance(eq, v.name, x, values, env), tolerance)) ?? null
}

const OR = '\\;\\lor\\;'

/** A short solution for answers found by checking values: the numbers put in, and what makes them true. */
function checked(eq: RelNode, name: string, found: number[], texts: Record<string, string>, env: Env, how: Step[] = []): FormulaResult {
  const half = HALF[env.angle]
  const put = Object.entries(texts).reduce<Node>((n, [k, src]) => substitute(n, k, parse(src, new Set(Object.keys(env.vars))).node!), eq)
  const solutions = found.map((value) => ({ value, exact: Number.isInteger(value) ? rational(value) : evalExact(parse(value === half ? 'π' : 'π/2').node!, env) }))
  const unit = how.length || env.angle !== 'DEG' ? '' : '^{\\circ}'
  return {
    solutions,
    steps: [
      { key: 'formula', latex: toLatex(eq) }, { key: 'substitute', latex: toLatex(put) }, ...how,
      { key: 'result', latex: solutions.map((s) => `${nameLatex(name)}=${show(s.value, s.exact, { digits: 8, exact: true }).latex}${unit}`).join(OR) },
    ],
  }
}

/** Solves a library formula, keeping to values its quantities can really have. Throws CalcError when there is no answer. */
export function solveFor(f: Formula, unknown: string, given: Record<string, string>, env: Env): Answer {
  const target = f.vars.find((v) => v.name === unknown)!
  const values: Record<string, number> = {}
  const texts: Record<string, string> = {}
  const rounding: Record<string, Rounding> = {}
  for (const v of f.vars) {
    if (v.name === unknown) continue
    const { src, value, rounding: how } = readGiven(v.name, given[v.name], env)
    const bad = checkGiven(v, value, env.angle)
    if (bad) return bad
    values[v.name] = value
    texts[v.name] = src
    rounding[v.name] = how
  }
  const equation = f.rearranged?.[unknown] ?? f.equation!
  const eq = parse(equation, new Set(f.vars.map((v) => v.name))).node
  if (eq?.type !== 'rel') throw new CalcError('SYNTAX', undefined, { token: equation })
  refuseEndlessChoices(eq, values, env)
  const wholes = f.vars.filter((v) => v.integer && v.name !== unknown).map((v) => values[v.name])
  const probes = probe(eq, target, values, wholes, env)
  if (everyValueFits(probes)) return { kind: 'any' }

  const half = HALF[env.angle]
  const solveWhole = (): FormulaResult => {
    let result: FormulaResult | null = null
    let failure: unknown
    try { result = solveFormula(equation, unknown, texts, target, env) } catch (e) { failure = e }
    let hints: number[] = []
    // Without the demand for a whole number: a term copied with ten digits gives n = 1000.0000003.
    try { hints = solveFormula(equation, unknown, texts, { min: target.min }, env).solutions.map((s) => s.value) } catch { /* the search below has to do */ }
    const found = wholeSolutions(eq, unknown, target.min ?? 0, values, rounding, env, [...hints, ...(result?.solutions.map((s) => s.value) ?? [])], wholes)
    if (!found) {
      // So many fit that they cannot be listed: n = 1, 3, 5, … for q = −1. Then the solver's own word counts, if its answers hold.
      if (!result) throw failure
      if (result.solutions.every((s) => balance(eq, unknown, s.value, values, env)?.gap === 0)) return result
    }
    if (!found?.length) throw new CalcError('NO_SOLUTION', undefined, { name: unknown })
    if (result && result.solutions.length === found.length && result.solutions.every((s, i) => s.value === found[i])) return result
    return checked(eq, unknown, found, texts, env, [{ key: 'numeric' }])
  }
  const solve = (): FormulaResult => {
    if (target.integer) return solveWhole()
    try {
      return solveFormula(equation, unknown, texts, target, env)
    } catch (e) {
      if (!target.flat || !(e instanceof CalcError) || e.code !== 'NO_SOLUTION') throw e
      // The solver keeps triangle angles strictly inside the range; these may sit on its ends.
      return solveFormula(equation, unknown, texts, { min: 0, max: half }, env)
    }
  }
  const special = landmark(eq, target, values, env)
  let result: FormulaResult
  try {
    result = solve()
    const off = result.solutions.map((s) => Math.abs(s.value - (special ?? NaN)) / half)
    if (special !== null && off.every((d) => d < 1e-5) && (off.length > 1 || off[0] > 1e-12)) result = checked(eq, unknown, [special], texts, env)
  } catch (e) {
    if (!(e instanceof CalcError)) throw e
    if (e.code === 'DIV_ZERO' && noValueFits(probes)) throw new CalcError('NO_SOLUTION', undefined, { name: unknown })
    // A cosine of 1.0000000001 comes from lengths copied with ten digits, and can only mean 1.
    const x = special ?? (e.code === 'INV_TRIG_DOMAIN' ? landmark(eq, target, values, env, 1e-9) : null)
    if (x === null) throw e
    result = checked(eq, unknown, [x], texts, env)
  }

  if (!result.solutions.length) {
    // Whatever the solver tried fits. The probes reach further, and may know better.
    const seen = probes.filter((p) => p !== null)
    if (seen.some((p) => !same(p, 1e-13))) throw new CalcError('NO_SOLUTION', undefined, { name: unknown })
    if (!seen.length || seen.some((p) => !p.lost)) return { kind: 'any' }
    // Times a factor too small for the machine, everything looks like 0, but only 0 is.
    result = checked(eq, unknown, [0], texts, env, [{ key: 'numeric' }])
  }

  const { min, max, open } = limits(target, env.angle)
  const dust = 1e-14 * Math.max(0, ...Object.values(values).map(Math.abs))
  // Beside a root at the limit itself, such as a side of 0, rounding leaves one just above it. Any other tiny answer is real.
  const rootAtLimit = open && same(balance(eq, unknown, min, values, env), 1e-14)
  const fits = result.solutions.map((s) => (!open || (s.value > min + (rootAtLimit ? dust : 0) && s.value < max)) && !(target.nonzero && s.value === 0) && (f.possible?.({ ...values, [unknown]: s.value }, half) ?? true))
  if (fits.every(Boolean)) return { kind: 'solved', result }
  if (!fits.some(Boolean)) throw new CalcError('NO_SOLUTION', undefined, { name: unknown })
  // Take the impossible answers out of the closing step as well, and say that this happened.
  const last = result.steps.at(-1)!
  const parts = last.latex?.split(OR) ?? []
  const steps = result.steps.slice(0, -1).filter((s) => s.key !== 'supplement' && s.key !== 'rejected')
  return {
    kind: 'solved',
    result: {
      solutions: result.solutions.filter((_, i) => fits[i]),
      steps: [...steps, { key: 'rejected' }, { ...last, latex: parts.length === fits.length ? parts.filter((_, i) => fits[i]).join(OR) : last.latex }],
    },
  }
}
