import type { Formula, FormulaVar } from '@/data/bagrutFormulas'
import type { RelNode } from '@/engine/ast'
import { CalcError, type ErrorCode } from '@/engine/errors'
import { evaluate, type Env } from '@/engine/evaluate'
import type { AngleMode } from '@/engine/exact'
import { solveFormula, type FormulaResult } from '@/engine/formulaSolver'
import { parse } from '@/engine/parser'
import { normalizeInput } from '@/engine/tokenizer'

/** A typed value that the quantity can never have, such as a side of −3 or a probability of 1.4. */
export interface BadGiven { kind: 'bad'; name: string; need: 'above' | 'atLeast' | 'between' | 'inside' | 'whole'; min: string; max: string }
export type Answer = { kind: 'solved'; result: FormulaResult } | { kind: 'any' } | BadGiven

const HALF: Record<AngleMode, number> = { DEG: 180, RAD: Math.PI, GRAD: 200 }

function limits(v: FormulaVar, angle: AngleMode): { min: number; max: number; open: boolean } {
  if (v.angle || v.acute) return { min: 0, max: HALF[angle] / (v.acute ? 2 : 1), open: !v.flat }
  return { min: v.min ?? -Infinity, max: v.max ?? Infinity, open: !!v.open }
}

function checkGiven(v: FormulaVar, x: number, angle: AngleMode): BadGiven | null {
  const { min, max, open } = limits(v, angle)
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
  const src = normalizeInput(text)
  const p = parse(src, new Set(Object.keys(env.vars)))
  const bad = p.diagnostics.find((d) => d.severity === 'error')
  if (bad) throw new CalcError(bad.code as ErrorCode, bad.span, bad.params)
  if (!p.node) throw new CalcError('EMPTY', undefined, { name })
  if (p.node.type === 'rel' || p.node.type === 'chain') throw new CalcError('SYNTAX', undefined, { token: src })
  const value = evaluate(p.node, env)
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new CalcError('NOT_A_NUMBER', undefined, { token: src })
  return { src, value }
}

/** True when the unknown makes no difference: 0·x = 0, or the ratio of a sequence with a single term. */
function anyValueFits(eq: RelNode, v: FormulaVar, values: Record<string, number>, env: Env): boolean {
  const { min, max } = limits(v, env.angle)
  const probes = v.integer ? [min + 1, min + 4, min + 9] : Number.isFinite(max) ? [0.13, 0.47, 0.81].map((k) => min + k * (max - min)) : [1.37, 47.1, 1290]
  return probes.every((x) => {
    try {
      const at: Env = { ...env, vars: { ...values, [v.name]: x }, exact: {}, broken: {} }
      const [l, r] = [evaluate(eq.l, at), evaluate(eq.r, at)] as number[]
      return Math.abs(l - r) <= 1e-13 * Math.max(Math.abs(l), Math.abs(r))
    } catch { return false }
  })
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
  if (eq?.type === 'rel' && anyValueFits(eq, target, values, env)) return { kind: 'any' }

  const half = HALF[env.angle]
  let result: FormulaResult
  try {
    result = solveFormula(equation, unknown, texts, target, env)
  } catch (e) {
    if (!target.flat || !(e instanceof CalcError) || e.code !== 'NO_SOLUTION') throw e
    // The solver keeps triangle angles strictly inside the range; these may sit on its ends.
    result = solveFormula(equation, unknown, texts, { min: 0, max: half }, env)
  }

  const { min, max, open } = limits(target, env.angle)
  const dust = 1e-14 * Math.max(0, ...Object.values(values).map(Math.abs))
  const fits = result.solutions.map((s) => (!open || (s.value > min + dust && s.value < max)) && (f.possible?.({ ...values, [unknown]: s.value }, half) ?? true))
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
