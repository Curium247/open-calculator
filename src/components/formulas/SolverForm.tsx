import { useMemo, useState } from 'react'
import type { Formula } from '@/data/bagrutFormulas'
import { CalcError, type Diagnostic } from '@/engine/errors'
import { nameLatex } from '@/engine/latex'
import { describe, fmt, useLang, useT } from '@/i18n'
import { useSettings } from '@/store/settings'
import { useEnv } from '@/store/variables'
import { Steps } from '../common/Steps'
import { Tex } from '../common/Tex'
import { present, useFormat } from '../scientific/Outcome'
import { bidi } from './bidi'
import { solveFor, type Answer } from './solve'

/** Pick the unknown, type what you know, get the answer with its working. Updates as you type. */
export function SolverForm({ f, unknown, onUnknown }: { f: Formula; unknown: string; onUnknown: (n: string) => void }) {
  const t = useT()
  const lang = useLang()
  const format = useFormat()
  const angle = useSettings((s) => s.angle)
  const { env } = useEnv()
  const [given, setGiven] = useState<Record<string, string>>({})
  const known = f.vars.filter((v) => v.name !== unknown)
  const ready = known.every((v) => given[v.name]?.trim())
  const hasAngle = f.vars.some((v) => v.angle)

  const result = useMemo((): Answer | Diagnostic | null => {
    if (!ready || !f.equation) return null
    try {
      return solveFor(f, unknown, Object.fromEntries(known.map((v) => [v.name, given[v.name]])), env)
    } catch (e) {
      if (e instanceof CalcError) return e.toDiagnostic()
      throw e
    }
    // `known` follows from f and unknown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f, unknown, given, ready, env])

  return (
    <div className="flex flex-col gap-3 rounded-ctl border border-line bg-sunken p-3">
      <label className="flex items-center gap-2 text-sm font-medium">{t.formulas.unknown}
        <select className="field !min-h-9 text-sm" value={unknown} onChange={(e) => onUnknown(e.target.value)}>
          {f.vars.map((v) => <option key={v.name} value={v.name}>{v[lang] ? bidi(`${v.name} – ${v[lang]}`) : v.name}</option>)}
        </select>
      </label>
      {known.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {known.map((v) => (
            <label key={v.name} className="text-xs text-ink-2">
              <span className="flex items-baseline gap-1.5 pb-1"><Tex className="text-ink">{nameLatex(v.name)}</Tex><span className="truncate">{bidi(v[lang])}</span></span>
              <input className="field field-math !min-h-9" value={given[v.name] ?? ''} onChange={(e) => setGiven({ ...given, [v.name]: e.target.value })} autoComplete="off" autoCapitalize="off" />
            </label>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {known.length > 0 && known.every((v) => v.sample) && <button type="button" className="btn btn-sm" onClick={() => setGiven(Object.fromEntries(known.map((v) => [v.name, sampleFor(v.sample!, !!v.angle, angle)])))}>{t.formulas.example}</button>}
        {hasAngle && <span className="text-xs text-ink-2">{fmt(t.formulas.angleNote, { unit: angle === 'DEG' ? t.header.deg : angle === 'RAD' ? t.header.rad : t.header.grad })}</span>}
      </div>
      {result && (
        'severity' in result ? (
          <div className="rounded-ctl bg-danger-soft p-2.5 text-sm" role="alert"><p className="font-medium text-danger">{describe(result, t).title}</p><p>{describe(result, t).why}</p></div>
        ) : result.kind === 'bad' ? (
          <div className="rounded-ctl bg-danger-soft p-2.5 text-sm" role="alert"><p className="font-medium text-danger">{fmt(t.formulas.badGiven, { name: result.name })}</p><p>{fmt(t.formulas.limits[result.need], { min: result.min, max: result.max })}</p></div>
        ) : result.kind === 'any' ? (
          <p className="text-sm font-medium" role="status"><Tex className="text-ink">{nameLatex(unknown)}</Tex>: {t.calc.all}</p>
        ) : (
          <div aria-live="polite">
            <div className="mb-3 overflow-x-auto overflow-y-hidden rounded-ctl border border-accent/40 bg-surface px-3 py-2.5 text-xl text-accent" dir="ltr">
              <Tex>{result.result.solutions.map((s) => `${nameLatex(unknown)}=${present(s.value, s.exact, format).latex}`).join('\\;\\lor\\;')}</Tex>
            </div>
            <Steps steps={result.result.steps} />
          </div>
        )
      )}
    </div>
  )
}

/** Samples are written in degrees; convert them when the calculator uses another unit. */
const sampleFor = (s: string, isAngle: boolean, mode: string): string => {
  const n = Number(s)
  if (!isAngle || mode === 'DEG' || !Number.isFinite(n)) return s
  return mode === 'RAD' ? `${n}π/180` : String(Number(((n * 10) / 9).toPrecision(8)))
}
