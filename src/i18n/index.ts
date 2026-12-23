import type { Diagnostic, QuickFix } from '@/engine/errors'
import type { Step } from '@/engine/steps'
import { useSettings, type Lang } from '@/store/settings'
import { en, type Dict } from './en'
import { he } from './he'

export type { Dict }
export const DICTS: Record<Lang, Dict> = { en, he }

/** Maths symbols in messages get ×, −, and an LTR isolate so they never reorder inside Hebrew. */
const pretty = (s: string): string => s.replace(/\*/g, '×').replace(/^-(?=[\d.])/, '−')
export const ltr = (s: string): string => `\u2066${s}\u2069`

export function fmt(template: string, params: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? ltr(pretty(String(params[k]))) : m))
}

export const useLang = (): Lang => useSettings((s) => s.lang)
export const useT = (): Dict => DICTS[useSettings((s) => s.lang)]

export function describe(d: Diagnostic, t: Dict): { title: string; why: string } {
  const e = t.errors[d.code]
  const via = d.params.via ? ` ${fmt(t.helper.via, { name: d.params.via })}` : ''
  return { title: fmt(e.title, d.params), why: fmt(e.why, d.params) + via }
}
export const fixLabel = (f: QuickFix, t: Dict): string => fmt(t.fixes[f.labelKey], f.params)
export const stepText = (s: Step, t: Dict): string =>
  s.key === 'derivRule' ? t.rules[s.params?.rule as keyof Dict['rules']] : fmt(t.steps[s.key], s.params)
