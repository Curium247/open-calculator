import { describe, expect, it } from 'vitest'
import { FORMULAS, formulaLatex, formulaTemplate, searchFormulas, type Formula } from '@/data/bagrutFormulas'
import { evaluateLine } from '@/engine/calc'
import { emptyEnv } from '@/engine/evaluate'
import { solveFormula } from '@/engine/formulaSolver'
import { classify } from '@/engine/graph/classify'
import { analyze } from '@/engine/graph/features'
import { parse } from '@/engine/parser'
import { slotNames } from '@/engine/names'
import katex from 'katex'

const env = emptyEnv({ angle: 'DEG' })
const num = (s: string) => Number(s)

/** Fills in the one variable without a sample by solving for it. */
function fullSample(f: Formula): Record<string, string> {
  const given = Object.fromEntries(f.vars.filter((v) => v.sample !== undefined).map((v) => [v.name, v.sample!]))
  const open = f.vars.filter((v) => v.sample === undefined)
  expect(open.length, `${f.id}: at most one variable may lack a sample`).toBeLessThanOrEqual(1)
  if (!open.length) return given
  const r = solveFormula(f.equation!, open[0].name, given, open[0], env)
  expect(r.solutions.length, f.id).toBeGreaterThan(0)
  return { ...given, [open[0].name]: String(r.solutions[0].value) }
}

describe('formula library data', () => {
  it('has unique ids, both languages, and covers every level', () => {
    expect(new Set(FORMULAS.map((f) => f.id)).size).toBe(FORMULAS.length)
    for (const f of FORMULAS) {
      expect(f.title.en && f.title.he && f.desc.en && f.desc.he, f.id).toBeTruthy()
      expect(/[\u0590-\u05ff]/.test(f.title.he), f.id).toBe(true)
      for (const v of f.vars) expect(v.en && v.he, `${f.id}.${v.name}`).toBeTruthy()
    }
    for (const l of ['3', '4', '5', 'ext'] as const) expect(FORMULAS.filter((f) => f.levels.includes(l)).length).toBeGreaterThan(5)
  })

  it.each(FORMULAS.map((f) => [f.id, f] as const))('%s renders and inserts cleanly', (_id, f) => {
    expect(() => katex.renderToString(formulaLatex(f), { throwOnError: true, strict: false })).not.toThrow()
    const t = formulaTemplate(f)
    const p = parse(t)
    expect(p.diagnostics.filter((d) => d.severity === 'error'), t).toEqual([])
    // Every blank must be explained by the legend.
    for (const s of slotNames(p.node!)) expect(f.vars.map((v) => v.name), `${f.id} slot ${s}`).toContain(s)
  })

  it.each(FORMULAS.filter((f) => f.graph).map((f) => [f.id, f] as const))('%s graph preset plots', (_id, f) => {
    const g = f.graph!
    const scope = Object.fromEntries(Object.entries(g.sliders ?? {}).map(([k, v]) => [k, v[0]]))
    for (const e of g.exprs) {
      const p = classify(e, scope, 'RAD', new Set(Object.keys(scope)))
      expect(p.missing, e).toEqual([])
      expect(p.curve, e).not.toBeNull()
    }
  })
})

describe('every solvable formula solves for every one of its variables', () => {
  const cases = FORMULAS.filter((f) => f.equation).flatMap((f) => f.vars.map((v) => [`${f.id} → ${v.name}`, f, v] as const))
  it.each(cases)('%s', (_name, f, v) => {
    const all = fullSample(f)
    const want = num(all[v.name])
    const { [v.name]: _, ...given } = all
    const r = solveFormula(f.equation!, v.name, given, v, env)
    const best = Math.min(...r.solutions.map((s) => Math.abs(s.value - want)))
    expect(best, `got ${r.solutions.map((s) => s.value)} wanted ${want}`).toBeLessThan(1e-6 * Math.max(1, Math.abs(want)))
    expect(r.steps.at(-1)!.key).toBe('result')
  })
})

describe('worked answers', () => {
  const solve = (id: string, unknown: string, given: Record<string, string>) => {
    const f = FORMULAS.find((x) => x.id === id)!
    return solveFormula(f.equation!, unknown, given, f.vars.find((v) => v.name === unknown)!, env).solutions.map((s) => s.value)
  }
  it('quadratic returns both roots', () => expect(solve('quadratic-formula', 'x', { a: '1', b: '-5', c: '6' })).toEqual([2, 3]))
  it('circle radius takes only the positive root', () => expect(solve('circle', 'R', { x: '3', y: '4', a: '0', b: '0' })).toEqual([5]))
  it('law of sines reports the ambiguous case', () => {
    const [p, q] = solve('law-of-sines', 'β', { a: '5', α: '30', b: '7' })
    expect(p).toBeCloseTo(44.427, 3)
    expect(p + q).toBeCloseTo(180, 9)
  })
  it('law of cosines finds the right angle in 3-4-5', () => expect(solve('law-of-cosines', 'γ', { a: '3', b: '4', c: '5' })).toEqual([90]))
  it('geometric sum finds the number of terms', () => expect(solve('geometric-sum', 'n', { S_n: '93', a_1: '3', q: '2' })).toEqual([5]))
  it('arithmetic sum rejects the negative term count', () => expect(solve('arithmetic-sum', 'n', { S_n: '210', a_1: '3', d: '4' })).toEqual([10]))
  it('z-score', () => expect(solve('z-score', 'z', { x: '85', μ: '70', σ: '10' })).toEqual([1.5]))
  it('impossible triangles are refused', () => expect(() => solve('law-of-cosines', 'γ', { a: '1', b: '2', c: '10' })).toThrow('INV_TRIG_DOMAIN'))
})

describe('search', () => {
  it('finds formulas in either language and filters by level', () => {
    expect(searchFormulas(FORMULAS, 'סינוסים', null, null).map((f) => f.id)).toContain('law-of-sines')
    expect(searchFormulas(FORMULAS, 'law cosines', null, null).map((f) => f.id)).toEqual(['law-of-cosines'])
    expect(searchFormulas(FORMULAS, '', '3', 'vectors')).toEqual([])
  })
  it('templates evaluate once filled', () => {
    const src = formulaTemplate(FORMULAS.find((f) => f.id === 'trapezoid')!).replace('{a}', '10').replace('{b}', '6').replace('{h}', '4')
    const o = evaluateLine(src, env).outcome
    expect(o.kind === 'value' && o.value).toBe(32)
  })
  it('sanity: preset extrema land where the text says', () => {
    const c = classify('y = x^3 - 3x', {}, 'RAD', new Set()).curve
    const f = c?.kind === 'function' ? analyze(c.f, -5, 5) : null
    expect(f?.points.filter((p) => p.kind === 'max').map((p) => [p.x, p.y])).toEqual([[-1, 2]])
  })
})
