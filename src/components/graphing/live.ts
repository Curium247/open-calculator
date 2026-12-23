import { compile, type Scope } from '@/engine/compile'
import type { Node } from '@/engine/ast'
import type { Env } from '@/engine/evaluate'
import type { AngleMode } from '@/engine/exact'
import { classifyCached, type Curve, type Plot } from '@/engine/graph/classify'
import { analyze, intersections, jumpsIn, rootsOf, type Feature, type Features } from '@/engine/graph/features'
import { integrate, type Fn1 } from '@/engine/numeric'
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

/** f′(x) by differences, or NaN where the slopes on the two sides do not meet: corners and jumps. */
function slopeAt(f: Fn1, x: number): number {
  const y = f(x)
  // A corner close by must not blur the answer here, so the step shrinks until it is out of reach.
  for (let h = 1e-3 * Math.max(1, Math.abs(x)), i = 0; i < 4; i++, h /= 16) {
    /** How far the slopes on either side differ over a step of s. */
    const bend = (s: number) => Math.abs(f(x + s) - 2 * y + f(x - s)) / s
    const wide = bend(h)
    if (!(wide <= 1e-6 * (1 + Math.abs(f(x + h) - y) / h) || bend(h / 8) < 0.5 * wide)) continue
    const d = (s: number) => (f(x + s) - f(x - s)) / (2 * s)
    // Straight through a jump, as sign(x) at 0: both sides agree, on a slope without limit.
    if (Math.abs(d(h / 8)) > 3 * Math.abs(d(h)) && Math.abs(d(h / 64)) > 3 * Math.abs(d(h / 8))) return NaN
    const [d1, d2, d3] = [d(h), d(h / 2), d(h / 4)]
    return (16 * (4 * d3 - d2) - (4 * d2 - d1)) / 45
  }
  return NaN
}

const slopes = new WeakMap<Node, { f: Fn1; node: Node | null; angle: AngleMode }>()
/** f′, symbolic when the rules cover it and numeric otherwise. */
export function slopeOf(c: FunctionCurve, angle: AngleMode): { f: Fn1; node: Node | null } {
  const hit = slopes.get(c.body)
  if (hit && hit.angle === angle) return hit
  const node = differentiate(c.body, c.variable, angle)
  let f: Fn1 = (x) => slopeAt(c.f, x)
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

/** ∫f. Steps and long ranges are taken piece by piece when one pass does not settle; NaN when it diverges. */
export function signedArea(f: Fn1, a: number, b: number): number {
  if (a > b) return -signedArea(f, b, a)
  const whole = integrate(f, a, b)
  if (Number.isFinite(whole)) return whole
  const cuts = [...jumpsIn(f, a, b), ...Array.from({ length: 65 }, (_, i) => a + ((b - a) * i) / 64)].sort((p, q) => p - q)
  let sum = 0
  for (let i = 1; i < cuts.length && !Number.isNaN(sum); i++) sum += integrate(f, cuts[i - 1], cuts[i])
  return sum
}
/** ∫|f − g|, split where the curves cross so each piece stays smooth. */
export function areaBetween(f: Fn1, g: Fn1, a: number, b: number): number {
  const [lo, hi] = [Math.min(a, b), Math.max(a, b)]
  if (lo === hi) return 0
  const gap = (x: number) => Math.abs(f(x) - g(x))
  const cuts = [lo, ...rootsOf((x) => f(x) - g(x), lo, hi).filter((x) => x > lo && x < hi), hi]
  let sum = 0
  for (let i = 1; i < cuts.length && !Number.isNaN(sum); i++) sum += signedArea(gap, cuts[i - 1], cuts[i])
  return sum
}
