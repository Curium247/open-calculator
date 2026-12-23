import type { LineResult } from '@/engine/calc'
import { isComplex, isMatrix, type Value } from '@/engine/evaluate'
import type { AngleMode, Exact } from '@/engine/exact'
import { nameLatex } from '@/engine/latex'
import { canToggle, show, type Shown } from '@/engine/present'
import { DICTS, fmt, useT, type Dict } from '@/i18n'
import { useSettings } from '@/store/settings'
import { Tex } from '../common/Tex'

export interface Format { digits: number; exact: boolean; polar: boolean; angle: AngleMode }
export function useFormat(): Format {
  const digits = useSettings((s) => s.digits)
  const exact = useSettings((s) => s.exact)
  const polar = useSettings((s) => s.polar)
  const angle = useSettings((s) => s.angle)
  return { digits, exact, polar, angle }
}

export const present = (v: Value, e: Exact | null, f: Format): Shown =>
  show(v, e, { digits: f.digits, exact: f.exact, polar: f.polar ? { angle: f.angle } : undefined })

/** The answer as LaTeX and plain text; also what copy and export use. */
export function answer(line: LineResult, f: Format, t: Dict): Shown | null {
  const o = line.outcome
  // LaTeX output stays in English: Hebrew inside \text needs packages most documents lack.
  const words = (k: 'all' | 'none' | 'noReal' | 'yes' | 'no'): Shown => ({ latex: `\\text{${DICTS.en.calc[k]}}`, plain: t.calc[k] })
  switch (o.kind) {
    case 'value': case 'assign': {
      const s = present(o.value, o.exact, f)
      return s
    }
    case 'equation': {
      const { unknown, solutions, scope } = o.result
      if (scope === 'all') return words('all')
      if (!solutions.length) return words(o.result.discriminant !== undefined && o.result.discriminant < 0 ? 'noReal' : 'none')
      const parts = solutions.map((s) => present(s.value, s.exact, f))
      const name = (i: number) => (solutions.length > 1 ? `${unknown.replace(/_.*|\d+$/, '')}_{${i + 1}}` : unknown)
      return {
        latex: parts.map((p, i) => `${solutions.length > 1 ? `${nameLatex(unknown.replace(/_.*|\d+$/, ''))}_{${i + 1}}` : nameLatex(unknown)}=${p.latex}`).join(',\\quad '),
        plain: parts.map((p, i) => `${name(i).replace(/[_{}]/g, '')} = ${p.plain}`).join(', '),
      }
    }
    case 'inequality': return { latex: o.latex, plain: o.latex.replace(/\\le\b/g, '≤').replace(/\\ge\b/g, '≥').replace(/\\lor/g, 'or').replace(/\\infty/g, '∞').replace(/\\;/g, ' ').replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '$1/$2').replace(/\\sqrt\{([^{}]*)\}/g, '√$1').replace(/\\[a-z]+/g, '').replace(/\s+/g, ' ').trim() }
    case 'truth': return words(o.holds ? 'yes' : 'no')
    default: return null
  }
}

/** Can the exact ↔ decimal switch change this answer? */
export function toggles(line: LineResult): boolean {
  const o = line.outcome
  if (o.kind === 'value' || o.kind === 'assign') return (isMatrix(o.value) ? o.value.rows.flat() : isComplex(o.value) ? [o.value.re, o.value.im] : []).some((x) => !Number.isInteger(x)) || (typeof o.value === 'number' && canToggle(o.value, o.exact))
  return o.kind === 'equation' && o.result.solutions.some((s) => typeof s.value !== 'number' || canToggle(s.value, s.exact))
}

const isWords = (line: LineResult): boolean => {
  const o = line.outcome
  return o.kind === 'truth' || (o.kind === 'equation' && !o.result.solutions.length)
}

export function Outcome({ line, className = '' }: { line: LineResult; className?: string }) {
  const t = useT()
  const f = useFormat()
  const o = line.outcome
  if (o.kind === 'curve') return <p className="text-sm text-ink-2">{t.calc.curve}</p>
  const a = answer(line, f, t)
  if (!a) return null
  if (isWords(line)) return <p className="text-lg font-medium">{a.plain}</p>
  const eq = o.kind === 'value' || o.kind === 'assign'
  const approx = eq && typeof o.value === 'number' && (!f.exact || !o.exact) && !Number.isInteger(o.value) && !(o.exact && Number(a.plain) === o.value)
  return (
    <span className={`inline-flex max-w-full flex-col items-start ${className}`} dir="ltr">
      <Tex label={a.plain}>{`${eq ? (approx ? '\\approx ' : '= ') : ''}${a.latex}`}</Tex>
      {o.kind === 'equation' && o.result.scope === 'interval' && o.result.window && (
        <span className="text-xs text-ink-2" dir="auto">{fmt(t.calc.window, { a: o.result.window[0], b: o.result.window[1] })}</span>
      )}
    </span>
  )
}
