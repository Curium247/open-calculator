import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Formula, Level } from '@/data/bagrutFormulas/types'
import { freeVars } from '@/engine/names'
import { hasErrors, parse } from '@/engine/parser'
import { normalizeInput } from '@/engine/tokenizer'
import { storage, uid } from './persist'

/** What the student typed; everything else about a custom formula is derived. */
export interface CustomFormula { id: string; title: string; note: string; equation: string; levels: Level[]; tags: string[] }

interface FormulaStore {
  custom: CustomFormula[]
  save: (f: Omit<CustomFormula, 'id'> & { id?: string }) => void
  remove: (id: string) => void
}

export const useFormulas = create<FormulaStore>()(
  persist(
    (set) => ({
      custom: [],
      save: (f) => set((s) => {
        const item: CustomFormula = { ...f, equation: normalizeInput(f.equation), id: f.id ?? `my-${uid()}` }
        return { custom: f.id ? s.custom.map((c) => (c.id === f.id ? item : c)) : [...s.custom, item] }
      }),
      remove: (id) => set((s) => ({ custom: s.custom.filter((c) => c.id !== id) })),
    }),
    { name: 'oc-formulas', storage, version: 1 },
  ),
)

export function asFormula(c: CustomFormula): Formula {
  const p = parse(c.equation)
  const vars = p.node ? [...freeVars(p.node)] : []
  const solvable = p.node?.type === 'rel' && p.node.op === '=' && !hasErrors(p.diagnostics) && vars.length > 0
  const plots = vars.some((v) => v === 'x' || v === 'y')
  return {
    id: c.id, category: 'custom', levels: c.levels,
    title: { en: c.title, he: c.title }, desc: { en: c.note, he: c.note },
    equation: solvable ? c.equation : undefined, insert: solvable ? undefined : c.equation, tags: c.tags,
    vars: vars.map((name) => ({ name, en: '', he: '' })),
    graph: plots && !hasErrors(p.diagnostics)
      ? { exprs: [c.equation], sliders: Object.fromEntries(vars.filter((v) => !['x', 'y'].includes(v)).map((v) => [v, [1, -10, 10, 0.1]])) }
      : undefined,
  }
}
