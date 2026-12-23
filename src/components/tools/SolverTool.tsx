import { useMemo, useState } from 'react'
import type { RelNode } from '@/engine/ast'
import { evaluateLine, hintSteps } from '@/engine/calc'
import { CalcError, type Diagnostic } from '@/engine/errors'
import { nameLatex } from '@/engine/latex'
import { hasErrors, parse } from '@/engine/parser'
import { solveSystem, type SystemResult } from '@/engine/solver'
import { normalizeInput } from '@/engine/tokenizer'
import { describe, fmt, useT } from '@/i18n'
import { readNumber } from '@/lib/readNumber'
import { useEnv } from '@/store/variables'
import { useSettings } from '@/store/settings'
import { numberText } from '../formulas/number'
import { Segmented } from '../common/Segmented'
import { Steps } from '../common/Steps'
import { Tex } from '../common/Tex'
import { Outcome, present, useFormat } from '../scientific/Outcome'

const START = { 2: ['2x + 3y = 12', 'x - y = 1'], 3: ['x + y + z = 6', '2x - y + z = 3', 'x + 2y - z = 2'] }

export function SolverTool() {
  const t = useT()
  const format = useFormat()
  const { env } = useEnv()
  const [size, setSize] = useState<'2' | '3'>('2')
  // Each size keeps its own equations, so looking at the other one loses nothing.
  const [all, setAll] = useState<Record<2 | 3, string[]>>(START)
  const n = Number(size) as 2 | 3
  const eqs = all[n]
  const names = ['x', 'y', 'z'].slice(0, n)

  const result = useMemo((): SystemResult | Diagnostic | 'linear' | null => {
    const parsed = eqs.map((e) => parse(normalizeInput(e), new Set(Object.keys(env.vars))))
    if (parsed.some((p) => !p.node || hasErrors(p.diagnostics))) return parsed.flatMap((p) => p.diagnostics).find((d) => d.severity === 'error') ?? null
    if (parsed.some((p) => p.node?.type !== 'rel' || p.node.op !== '=')) return null
    // The unknowns must stay unknown even if the student has stored an x.
    const vars = { ...env.vars }
    for (const k of ['x', 'y', 'z'].slice(0, n)) delete vars[k]
    try { return solveSystem(parsed.map((p) => p.node as RelNode), ['x', 'y', 'z'].slice(0, n), { ...env, vars }) } catch (e) {
      if (e instanceof CalcError) return e.code === 'NOT_A_NUMBER' || e.code === 'SYNTAX' ? 'linear' : e.toDiagnostic()
      throw e
    }
  }, [eqs, n, env])

  return (
    <div className="flex flex-col gap-7">
      <section className="flex flex-col gap-3">
        <h3 className="font-semibold">{t.tools.system}</h3>
        <Segmented wide size="sm" label={t.tools.system} value={size} onChange={setSize} options={[{ value: '2', label: t.tools.size2 }, { value: '3', label: t.tools.size3 }]} />
        {names.map((_, i) => <input key={i} className="field field-math" aria-label={fmt(t.tools.eq, { n: i + 1 })} value={eqs[i]} onChange={(e) => setAll({ ...all, [n]: eqs.map((q, k) => (k === i ? e.target.value : q)) })} autoComplete="off" autoCapitalize="off" spellCheck={false} />)}
        {result === 'linear' && <p className="text-sm text-danger" role="alert">{t.tools.linearOnly}</p>}
        {result && typeof result === 'object' && 'severity' in result && <p className="text-sm text-danger" role="alert">{describe(result, t).title}</p>}
        {result && typeof result === 'object' && 'status' in result && (
          <div aria-live="polite">
            <div className="sheet mb-4 overflow-x-auto overflow-y-hidden rounded-ctl border border-line p-3 text-lg text-accent">
              {result.status === 'unique' ? <span dir="ltr" className="block"><Tex>{result.values.map((v) => `${nameLatex(v.name)}=${present(v.sol.value, v.sol.exact, format).latex}`).join(',\\quad ')}</Tex></span> : <span className="text-base font-medium">{result.status === 'none' ? t.tools.none : t.tools.infinite}</span>}
            </div>
            <Steps steps={result.steps} />
          </div>
        )}
      </section>
      <Quadratic />
    </div>
  )
}

/** Judged in the form that is solved, so that a field never looks fine while something else is computed. */
const coefficient = (text: string) => (text.trim() ? readNumber(`(${numberText(text)})`) : null)

function Quadratic() {
  const t = useT()
  const angle = useSettings((s) => s.angle)
  const complex = useSettings((s) => s.complex)
  const [c, setC] = useState({ a: '1', b: '-5', c: '6' })
  const line = useMemo(() => {
    if (Object.values(c).some((v) => coefficient(v) === null)) return null
    // Kept as typed: 1/3 has to stay 1/3, because a rounded value can turn a double root into two.
    const p = (v: string) => (/^[\d.]+$/.test(v.trim()) ? v.trim() : `(${numberText(v)})`)
    const src = `${p(c.a)}*x^2 + ${p(c.b)}*x + ${p(c.c)} = 0`
    return evaluateLine(src, { vars: {}, exact: {}, broken: {}, angle, complex })
  }, [c, angle, complex])
  const env = { vars: {}, exact: {}, broken: {}, angle, complex }
  return (
    <section className="flex flex-col gap-3 border-t border-line pt-5">
      <h3 className="font-semibold">{t.tools.quad} <span dir="ltr" className="ms-1 font-mono text-sm font-normal text-ink-2">{t.tools.quadHint}</span></h3>
      <div dir="ltr" className="grid grid-cols-3 gap-2">
        {(['a', 'b', 'c'] as const).map((k) => <label key={k} className="label"><Tex>{k}</Tex><input className="field field-math" value={c[k]} aria-invalid={coefficient(c[k]) === null || undefined} onChange={(e) => setC({ ...c, [k]: e.target.value })} autoComplete="off" /></label>)}
      </div>
      {line && <div className="sheet overflow-x-auto overflow-y-hidden rounded-ctl border border-line p-3 text-lg text-accent"><Outcome line={line} /></div>}
      {line && <Steps steps={hintSteps(line, env)} />}
    </section>
  )
}
