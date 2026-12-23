import { compile, type Scope } from '@/engine/compile'
import type { Node } from '@/engine/ast'
import type { Env } from '@/engine/evaluate'
import type { AngleMode } from '@/engine/exact'
import { classifyCached, type Curve, type Plot } from '@/engine/graph/classify'
import { analyze, intersections, type Feature, type Features } from '@/engine/graph/features'
import { derivative, integrate, type Fn1 } from '@/engine/numeric'
import { numericScope } from '@/engine/solver'
import { differentiate } from '@/engine/symbolic'
import type { GraphItem } from '@/store/graph'

/** One mutable scope read by every compiled curve, so a slider move costs a redraw and nothing else. */
const scope: Scope = Object.create(null)
let scopeEnv: Env | null = null
let version = 0

export function syncScope(env: Env): number {
  if (env === scopeEnv) return version
  scopeEnv = env
  const next = numericScope(env)
  for (const k of Object.keys(scope)) if (!(k in next)) delete scope[k]
  Object.assign(scope, next)
  return ++version
}
export const liveScope = (): Scope => scope

export function plotOf(src: string, env: Env): Plot {
  syncScope(env)
  return classifyCached(src, scope, env.angle, new Set(Object.keys(scope)))
}

export type FunctionCurve = Extract<Curve, { kind: 'function' }>
export const asFunction = (p: Plot | undefined): FunctionCurve | null => (p?.curve?.kind === 'function' && p.curve.axis === 'x' ? p.curve : null)

const slopes = new WeakMap<Node, { f: Fn1; node: Node | null; angle: AngleMode }>()
/** f′, symbolic when the rules cover it and numeric otherwise. */
export function slopeOf(c: FunctionCurve, angle: AngleMode): { f: Fn1; node: Node | null } {
  const hit = slopes.get(c.body)
  if (hit && hit.angle === angle) return hit
  const node = differentiate(c.body, c.variable, angle)
  let f: Fn1 = (x) => derivative(c.f, x)
  if (node) {
    const run = compile(node, angle)
    const s = Object.create(scope) as Scope
    // Outside f's own domain the formula for f′ may still produce numbers; hide those.
    f = (x) => { if (!Number.isFinite(c.f(x))) return NaN; s[c.variable] = x; return run(s) }
  }
  const out = { f, node, angle }
  slopes.set(c.body, out)
  return out
}

const features = new Map<string, { key: string; value: Features }>()
export function featuresOf(item: GraphItem, c: FunctionCurve, angle: AngleMode, x0: number, x1: number): Features {
  const key = `${item.src}|${version}|${angle}|${x0}|${x1}`
  const hit = features.get(item.id)
  if (hit?.key === key) return hit.value
  const value = analyze(c.f, x0, x1)
  if (features.size > 80) features.clear()
  features.set(item.id, { key, value })
  return value
}

const crossings = new Map<string, { key: string; value: Feature[] }>()
export function crossingsOf(a: GraphItem, f: Fn1, b: GraphItem, g: Fn1, angle: AngleMode, x0: number, x1: number): Feature[] {
  const id = `${a.id}|${b.id}`
  const key = `${a.src}|${b.src}|${version}|${angle}|${x0}|${x1}`
  const hit = crossings.get(id)
  if (hit?.key === key) return hit.value
  const value = intersections(f, g, x0, x1)
  if (crossings.size > 200) crossings.clear()
  crossings.set(id, { key, value })
  return value
}

export const signedArea = (f: Fn1, a: number, b: number): number => { try { return integrate(f, a, b) } catch { return NaN } }
/** ∫|f − g|, split where the curves cross so each piece stays smooth. */
export function areaBetween(f: Fn1, g: Fn1, a: number, b: number): number {
  const [lo, hi] = [Math.min(a, b), Math.max(a, b)]
  if (lo === hi) return 0
  const cuts = [lo, ...intersections(f, g, lo, hi).map((p) => p.x).filter((x) => x > lo && x < hi).sort((p, q) => p - q), hi]
  let sum = 0
  for (let i = 1; i < cuts.length; i++) sum += Math.abs(signedArea((x) => f(x) - g(x), cuts[i - 1], cuts[i]))
  return sum
}
