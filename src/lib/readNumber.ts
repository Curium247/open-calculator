import { emptyEnv, evaluate } from '@/engine/evaluate'
import { hasErrors, parse } from '@/engine/parser'

/** Reads "3", "-1.5", "3/4" or "2pi" from a small field; null while it is not yet a number. */
export function readNumber(text: string): number | null {
  const s = text.trim().replace('−', '-')
  if (!s) return null
  const direct = Number(s)
  if (Number.isFinite(direct)) return direct
  const p = parse(s)
  if (!p.node || hasErrors(p.diagnostics)) return null
  try {
    const v = evaluate(p.node, emptyEnv({ angle: 'RAD' }))
    return typeof v === 'number' && Number.isFinite(v) ? v : null
  } catch { return null }
}
