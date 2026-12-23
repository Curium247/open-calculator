import type { Formula, FormulaVar } from '@/data/bagrutFormulas'
import type { Node, RelNode } from '@/engine/ast'
import { CalcError, type ErrorCode } from '@/engine/errors'
import { evalExact, evaluate, type Env } from '@/engine/evaluate'
import { rational, type AngleMode } from '@/engine/exact'
import { solveFormula, type FormulaResult } from '@/engine/formulaSolver'
import { nameLatex, toLatex } from '@/engine/latex'
import { parse } from '@/engine/parser'
import { show } from '@/engine/present'
import { substitute } from '@/engine/symbolic'
import { numberText } from './number'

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
function readGiven(name: string, text: string, env: Env): { src: string; value: number } {
  const src = numberText(text)
  const p = parse(src, new Set(Object.keys(env.vars)))
  const bad = p.diagnostics.find((d) => d.severity === 'error')
  if (bad) throw new CalcError(bad.code as ErrorCode, bad.span, bad.params)
  if (!p.node) throw new CalcError('EMPTY', undefined, { name })
  if (p.node.type === 'rel' || p.node.type === 'chain') throw new CalcError('SYNTAX', undefined, { token: src })
  const value = evaluate(p.node, env)
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new CalcError('NOT_A_NUMBER', undefined, { token: src })
  return { src, value }
}

/** Both sides of the equation with the unknown set to x; null where they are undefined. */
function sides(eq: RelNode, name: string, x: number, values: Record<string, number>, env: Env): [number, number] | null {
  try {
    const at: Env = { ...env, vars: { ...values, [name]: x }, exact: {}, broken: {} }
    const [l, r] = [evaluate(eq.l, at), evaluate(eq.r, at)]
    return typeof l === 'number' && typeof r === 'number' && Number.isFinite(l) && Number.isFinite(r) ? [l, r] : null
  } catch { return null }
}
const same = (p: [number, number] | null, tolerance: number) => !!p && Math.abs(p[0] - p[1]) <= tolerance * Math.max(Math.abs(p[0]), Math.abs(p[1]))

/** What happens when the unknown drops out: 0·x = 0 is true for every value, 0·x = 1 for none. */
function withoutUnknown(eq: RelNode, v: FormulaVar, values: Record<string, number>, env: Env): 'any' | 'none' | null {
  const { min, max } = limits(v, env.angle)
  // The very large and very small probes tell a coefficient of 0 from one that is merely tiny.
  const probes = v.integer ? [min, min + 1, min + 4, min + 9, 1e15] : Number.isFinite(max) ? [0.13, 0.47, 0.81].map((k) => min + k * (max - min)) : [1e-150, 1.37, 47.1, 1290, 1e150]
  const at = probes.map((x) => sides(eq, v.name, x, values, env))
  if (at.every((p) => same(p, 1e-13))) return 'any'
  return at.every((p) => p && p[0] === at[0]![0] && p[1] === at[0]![1]) ? 'none' : null
}

/**
 * The angle 0, 90° or 180° when the equation holds there. Rounding hides these from the solver: with
 * |u| = |v| = √13 the cosine comes out a hair above or below 1, so it finds nothing, or 0.000001°.
 */
function landmark(eq: RelNode, v: FormulaVar, values: Record<string, number>, env: Env): number | null {
  if (!v.angle) return null
  const half = HALF[env.angle]
  return [half / 2, ...(v.flat ? [0, half] : [])].find((x) => same(sides(eq, v.name, x, values, env), 1e-14)) ?? null
}

/** A short solution for such an angle: the numbers put in, and the angle that makes them true. */
function atLandmark(eq: RelNode, name: string, x: number, texts: Record<string, string>, env: Env): FormulaResult {
  const half = HALF[env.angle]
  const exact = env.angle !== 'RAD' ? rational(x) : x === 0 ? rational(0) : evalExact(parse(x === half ? 'π' : 'π/2').node!, env)
  const put = Object.entries(texts).reduce<Node>((n, [k, src]) => substitute(n, k, parse(src, new Set(Object.keys(env.vars))).node!), eq)
  return {
    solutions: [{ value: x, exact }],
    steps: [
      { key: 'formula', latex: toLatex(eq) }, { key: 'substitute', latex: toLatex(put) },
      { key: 'result', latex: `${nameLatex(name)}=${show(x, exact, { digits: 8, exact: true }).latex}${env.angle === 'DEG' ? '^{\\circ}' : ''}` },
    ],
  }
}

const OR = '\\;\\lor\\;'

/** Solves a library formula, keeping to values its quantities can really have. Throws CalcError when there is no answer. */
export function solveFor(f: Formula, unknown: string, given: Record<string, string>, env: Env): Answer {
  const target = f.vars.find((v) => v.name === unknown)!
  const values: Record<string, number> = {}
  const texts: Record<string, string> = {}
  for (const v of f.vars) {
    if (v.name === unknown) continue
    const { src, value } = readGiven(v.name, given[v.name], env)
    const bad = checkGiven(v, value, env.angle)
    if (bad) return bad
    values[v.name] = value
    texts[v.name] = src
  }
  const equation = f.rearranged?.[unknown] ?? f.equation!
  const eq = parse(equation, new Set(f.vars.map((v) => v.name))).node
  if (eq?.type !== 'rel') throw new CalcError('SYNTAX', undefined, { token: equation })
  const without = withoutUnknown(eq, target, values, env)
  if (without === 'any') return { kind: 'any' }
  if (without === 'none') throw new CalcError('NO_SOLUTION', undefined, { name: unknown })

  const half = HALF[env.angle]
  const solve = (): FormulaResult => {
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
    if (special !== null && off.every((d) => d < 1e-5) && (off.length > 1 || off[0] > 1e-12)) result = atLandmark(eq, unknown, special, texts, env)
  } catch (e) {
    if (special === null || !(e instanceof CalcError)) throw e
    result = atLandmark(eq, unknown, special, texts, env)
  }

  const { min, max, open } = limits(target, env.angle)
  const dust = 1e-14 * Math.max(0, ...Object.values(values).map(Math.abs))
  // Beside a root at the limit itself, such as a side of 0, rounding leaves one just above it. Any other tiny answer is real.
  const rootAtLimit = open && same(sides(eq, unknown, min, values, env), 1e-14)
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
