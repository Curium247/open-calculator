import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Formula, Level } from '@/data/bagrutFormulas/types'
import { toLatex } from '@/engine/latex'
import { freeVars, isConstant } from '@/engine/names'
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
        // A formula deleted while its form was still open is added back rather than lost.
        return { custom: s.custom.some((c) => c.id === item.id) ? s.custom.map((c) => (c.id === item.id ? item : c)) : [...s.custom, item] }
      }),
      remove: (id) => set((s) => ({ custom: s.custom.filter((c) => c.id !== id) })),
    }),
    { name: 'oc-formulas', storage, version: 1 },
  ),
)

export function asFormula(c: CustomFormula): Formula {
  const p = parse(c.equation)
  const names = p.node ? [...freeVars(p.node)] : []
  // In f(x) = … or v(t) = 5t the letter in front is a name for the function, not a quantity to solve for. a(b) = c is a product.
  const [, name, arg, right] = /^\s*(\p{L}(?:_\w+)?)\s*\(\s*(\p{L}(?:_\w+)?)\s*\)\s*=(.*)$/su.exec(c.equation) ?? []
  const used = p.node?.type === 'rel' ? [...freeVars(p.node.r)] : []
  const head = name && p.node?.type === 'rel' && name !== arg && !isConstant(name) && !isConstant(arg) && !used.includes(name) && (used.includes(arg) || ['f', 'g', 'h', 'P'].includes(name)) ? name : undefined
  const vars = head ? used : names
  const solvable = p.node?.type === 'rel' && p.node.op === '=' && !hasErrors(p.diagnostics) && vars.length > 0 && !head
  const plots = head ? arg === 'x' : names.some((v) => v === 'x' || v === 'y')
  return {
    id: c.id, category: 'custom', levels: c.levels,
    title: { en: c.title, he: c.title }, desc: { en: c.note, he: c.note },
    equation: solvable ? c.equation : undefined, insert: solvable ? undefined : head ? right.trim() : c.equation, latex: head && p.node ? toLatex(p.node) : undefined, tags: c.tags,
    vars: vars.map((name) => ({ name, en: '', he: '' })),
    graph: plots && !hasErrors(p.diagnostics)
      ? { exprs: [head && !['f', 'g', 'h'].includes(head) ? `y = ${right.trim()}` : c.equation], sliders: Object.fromEntries(vars.filter((v) => !['x', 'y'].includes(v)).map((v) => [v, [1, -10, 10, 0.1]])) }
      : undefined,
  }
}
