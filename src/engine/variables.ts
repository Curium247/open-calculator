import { type Node, type Span } from './ast'
import { CalcError, type Diagnostic } from './errors'
import { evalExact, evaluate, type Env, type Value } from './evaluate'
import type { AngleMode, Exact } from './exact'
import { freeVars, isConstant, resolveFn } from './names'
import { hasErrors, parse } from './parser'

export interface Slider { min: number; max: number; step: number }
export interface VarDef { name: string; expr: string; slider?: Slider }

export interface VarResult {
  def: VarDef
  node: Node | null
  value: Value | null
  error: Diagnostic | null
  /** Names this definition reads directly. */
  deps: string[]
}

const WHOLE: Span = { start: 0, end: 0 }

/** Resolves every definition in dependency order; a cycle marks each member as broken. */
export function resolveVariables(defs: readonly VarDef[], angle: AngleMode, complex: boolean): { env: Env; results: Map<string, VarResult> } {
  const env: Env = { vars: {}, exact: {}, broken: {}, angle, complex }
  const results = new Map<string, VarResult>()
  const known = new Set(defs.map((d) => d.name))
  const byName = new Map(defs.map((d) => [d.name, d]))
  const parsed = new Map(defs.map((d) => [d.name, parse(d.expr, known)]))
  const stack: string[] = []

  const fail = (d: VarDef, node: Node | null, deps: string[], e: CalcError) => {
    env.broken[d.name] = e
    results.set(d.name, { def: d, node, value: null, error: e.toDiagnostic(), deps })
  }

  const visit = (name: string): void => {
    if (results.has(name)) return
    const def = byName.get(name)!
    const p = parsed.get(name)!
    const deps = p.node ? [...freeVars(p.node)].filter((x) => known.has(x)) : []
    const at = stack.indexOf(name)
    if (at >= 0) {
      const loop = [...stack.slice(at), name]
      for (const m of new Set(loop)) {
        const md = byName.get(m)!
        const mn = parsed.get(m)!.node
        fail(md, mn, mn ? [...freeVars(mn)].filter((x) => known.has(x)) : [], new CalcError('CIRCULAR', mn?.span ?? WHOLE, { name: m, path: loop.join(' → ') }))
      }
      return
    }
    stack.push(name)
    deps.forEach(visit)
    stack.pop()
    if (results.has(name)) return
    if (!p.node || hasErrors(p.diagnostics)) {
      const d = p.diagnostics.find((x) => x.severity === 'error')
      fail(def, p.node, deps, d ? new CalcError(d.code as never, d.span, d.params, d.fixes) : new CalcError('EMPTY', WHOLE, { name }))
      return
    }
    try {
      const value = evaluate(p.node, env)
      const exact: Exact | null = typeof value === 'number' ? evalExact(p.node, env) : null
      env.vars[name] = value
      if (exact) env.exact[name] = exact
      results.set(name, { def, node: p.node, value, error: null, deps })
    } catch (e) {
      if (!(e instanceof CalcError)) throw e
      fail(def, p.node, deps, e)
    }
  }
  defs.forEach((d) => visit(d.name))
  return { env, results }
}

/** Every variable that changes when `name` changes. */
export function dependents(name: string, results: ReadonlyMap<string, VarResult>): string[] {
  const out = new Set<string>()
  const add = (n: string) => {
    for (const [k, r] of results) if (r.deps.includes(n) && !out.has(k)) { out.add(k); add(k) }
  }
  add(name)
  out.delete(name)
  return [...out]
}

export type NameProblem = 'format' | 'constant' | 'function' | 'taken'
export function checkName(name: string, taken: readonly string[]): NameProblem | null {
  if (!/^(?:[A-Za-z][A-Za-z]*|[\u0391-\u03a9\u03b1-\u03c9])(?:_[A-Za-z0-9]+)?\d*$/.test(name)) return 'format'
  if (isConstant(name) || ['pi', 'phi', 'infinity', 'i', 'Ans', 'ans', 'mod'].includes(name)) return 'constant'
  if (resolveFn(name)) return 'function'
  return taken.includes(name) ? 'taken' : null
}
