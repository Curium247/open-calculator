import { bin, unparen, type Node, type RelOp } from '../ast'
import { compile, type Compiled, type Scope } from '../compile'
import type { Diagnostic } from '../errors'
import type { AngleMode } from '../exact'
import { freeVars } from '../names'
import { hasErrors, parse } from '../parser'
import { plotWarnings, sanityWarnings } from '../sanity'

export type Curve =
  /** y = f(x), or x = f(y) when `axis` is 'y'. */
  | { kind: 'function'; axis: 'x' | 'y'; f: (t: number) => number; body: Node; variable: string }
  | { kind: 'polar'; f: (t: number) => number; body: Node; variable: string }
  | { kind: 'parametric'; x: (t: number) => number; y: (t: number) => number }
  | { kind: 'points'; points: { x: number; y: number }[] }
  | { kind: 'implicit'; F: (x: number, y: number) => number }
  /** Shaded where F ≤ 0 on every edge; explicit bounds keep edges crisp. */
  | { kind: 'region'; test: (x: number, y: number) => boolean; edges: { F: (x: number, y: number) => number; strict: boolean }[] }

export interface Plot {
  src: string
  node: Node | null
  curve: Curve | null
  diagnostics: Diagnostic[]
  /** Letters that need a value before the curve can be drawn. */
  missing: string[]
  uses: string[]
}

const some = (s: ReadonlySet<string>, letters: string) => [...letters].some((c) => s.has(c))
/** The letter along the horizontal axis; y = t² and y = sin θ are drawn against their own. */
const running = (free: ReadonlySet<string>): string => (free.has('x') ? 'x' : free.has('t') ? 't' : free.has('θ') ? 'θ' : 'x')

/** The coordinates this kind of graph supplies itself; every other letter needs a value from somewhere. */
function driven(n: Node, free: ReadonlySet<string>): ReadonlySet<string> {
  const point = (p: Node) => p.type === 'tuple' && p.items.length === 2
  // Not drawable at all, so asking for values would mislead.
  if ((n.type === 'list' && !n.items.every(point)) || (n.type === 'tuple' && !point(n))) return free
  if (n.type === 'list') return new Set()
  if (n.type === 'tuple') return new Set(free.has('t') ? 't' : free.has('θ') ? 'θ' : '')
  if (n.type === 'rel' || n.type === 'chain') {
    if (!some(free, 'xy')) return new Set(n.type === 'rel' && n.op === '=' && [n.l, n.r].some((s) => { const u = unparen(s); return u.type === 'var' && u.name === 'r' }) ? 'rθ' : 'rθt')
    if (n.type === 'rel' && n.op === '=') {
      const [l, r] = [unparen(n.l), unparen(n.r)]
      const other = l.type === 'var' && l.name === 'y' ? r : r.type === 'var' && r.name === 'y' ? l : null
      const inOther = other && freeVars(other)
      if (inOther && !some(inOther, 'xy')) return new Set(['y', running(inOther)])
    }
    return new Set('xy')
  }
  return some(free, 'xy') ? new Set('xy') : new Set(free.has('θ') ? 'θ' : 't')
}

const cache = new Map<string, Plot>()

/**
 * Works out what kind of graph an expression describes. `scope` is read live by the
 * returned closures, so moving a slider needs no re-parse, only a redraw.
 */
export function classify(src: string, scope: Scope, angle: AngleMode, names: ReadonlySet<string>): Plot {
  const p = parse(src, names)
  const uses = p.node ? [...freeVars(p.node)] : []
  const base: Plot = { src, node: p.node, curve: null, diagnostics: p.diagnostics, missing: [], uses }
  if (!p.node || hasErrors(p.diagnostics) || p.diagnostics.some((d) => d.code === 'EQ_MISSING_SIDE')) return base
  let node = p.node

  // f(x) = …, y(x) = …, r(θ) = … read as y = … and r = …
  if (node.type === 'rel' && node.l.type === 'bin' && node.l.implicit && node.l.l.type === 'var' && node.l.r.type === 'paren') {
    const [head, arg] = [node.l.l.name, unparen(node.l.r)]
    if (arg.type === 'var' && ((/^[fghy]$/.test(head) && (arg.name === 'x' || arg.name === 't')) || (head === 'r' && arg.name === 'θ'))) {
      node = { ...node, l: { ...node.l.l, name: head === 'r' ? 'r' : 'y' } }
    }
  }

  const free = freeVars(node)
  const own = driven(node, free)
  const missing = [...free].filter((v) => !own.has(v) && !names.has(v))
  const warnings = [...p.diagnostics, ...sanityWarnings(node, angle, src), ...plotWarnings(node, angle, names)]
  const out = { ...base, node, diagnostics: warnings, missing }
  if (missing.length) return out
  return { ...out, curve: curveOf(node, scope, angle, free) }
}

function curveOf(n: Node, scope: Scope, angle: AngleMode, free: Set<string>): Curve | null {
  // "y < 50%" compares two values; it must not be read as "y less 50 percent".
  const minus = (a: Node, b: Node) => bin('-', a, b.type === 'percent' ? { type: 'paren', arg: b, closed: true, span: b.span } : b)
  const fn1 = (body: Node, name: string) => {
    const c = compile(body, angle)
    // A private child scope: coordinates shadow any variable of the same name.
    const s = Object.create(scope) as Scope
    return (t: number) => { s[name] = t; return c(s) }
  }
  const fn2 = (body: Node) => {
    const c = compile(body, angle)
    const s = Object.create(scope) as Scope
    return (x: number, y: number) => { s.x = x; s.y = y; return c(s) }
  }

  if (n.type === 'tuple' && n.items.length === 2) {
    const vs = freeVars(n)
    const param = vs.has('t') ? 't' : vs.has('θ') ? 'θ' : null
    if (param) return { kind: 'parametric', x: fn1(n.items[0], param), y: fn1(n.items[1], param) }
    return pointsOf([n], scope, angle)
  }
  if (n.type === 'list') return n.items.every((i) => i.type === 'tuple' && i.items.length === 2) ? pointsOf(n.items, scope, angle) : null

  if (n.type === 'tuple' || n.type === 'matrix') return null

  if (n.type === 'rel' && n.op === '=') {
    const [l, r] = [unparen(n.l), unparen(n.r)]
    for (const [a, b] of [[l, r], [r, l]]) {
      if (a.type !== 'var') continue
      const inB = freeVars(b)
      if (a.name === 'y' && !inB.has('y')) return { kind: 'function', axis: 'x', f: fn1(b, running(inB)), body: b, variable: running(inB) }
      if (a.name === 'r' && !inB.has('r') && !inB.has('x') && !inB.has('y')) return { kind: 'polar', f: fn1(b, 'θ'), body: b, variable: 'θ' }
    }
    for (const [a, b] of [[l, r], [r, l]]) {
      if (a.type === 'var' && a.name === 'x' && !freeVars(b).has('x')) return { kind: 'function', axis: 'y', f: fn1(b, 'y'), body: b, variable: 'y' }
    }
    return some(free, 'xy') ? { kind: 'implicit', F: fn2(minus(n.l, n.r)) } : null
  }
  if (n.type === 'rel' || n.type === 'chain') {
    const parts = n.type === 'rel' ? [n] : n.parts
    if (parts.some((q) => q.op === '!=' || q.op === '=') || !some(free, 'xy')) return null
    // Orient each part so that inside always means F ≤ 0.
    const tests = parts.map((q) => ({ F: fn2(q.op === '<' || q.op === '<=' ? minus(q.l, q.r) : minus(q.r, q.l)), op: q.op as RelOp }))
    return {
      kind: 'region',
      test: (x, y) => tests.every(({ F }) => F(x, y) <= 0),
      edges: tests.map(({ F, op }) => ({ F, strict: op === '<' || op === '>' })),
    }
  }
  if (free.has('y') && !free.has('x')) return { kind: 'function', axis: 'y', f: fn1(n, 'y'), body: n, variable: 'y' }
  if (free.has('y')) return null
  if (free.has('θ') && !free.has('x')) return { kind: 'polar', f: fn1(n, 'θ'), body: n, variable: 'θ' }
  const variable = running(free)
  return { kind: 'function', axis: 'x', f: fn1(n, variable), body: n, variable }
}

function pointsOf(items: Node[], scope: Scope, angle: AngleMode): Curve {
  const cs: [Compiled, Compiled][] = items.map((i) => {
    const t = i as Extract<Node, { type: 'tuple' }>
    return [compile(t.items[0], angle), compile(t.items[1], angle)]
  })
  return { kind: 'points', get points() { return cs.map(([x, y]) => ({ x: x(scope), y: y(scope) })) } }
}

/** classify() with memoisation on everything that can change its answer except live values. */
export function classifyCached(src: string, scope: Scope, angle: AngleMode, names: ReadonlySet<string>): Plot {
  const key = `${angle}|${[...names].sort().join(',')}|${src}`
  const hit = cache.get(key)
  if (hit && scopes.get(hit) === scope) return hit
  const plot = classify(src, scope, angle, names)
  if (cache.size > 300) cache.clear()
  cache.set(key, plot)
  scopes.set(plot, scope)
  return plot
}
const scopes = new WeakMap<Plot, Scope>()
