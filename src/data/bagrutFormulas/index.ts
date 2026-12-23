import { print } from '@/engine/print'
import { parse } from '@/engine/parser'
import { toLatex } from '@/engine/latex'
import type { Node } from '@/engine/ast'
import { algebra } from './algebra'
import { analytic } from './analytic'
import { calculus } from './calculus'
import { geometry } from './geometry'
import { probability } from './probability'
import { sequences } from './sequences'
import { trig } from './trig'
import { complexNumbers, vectors } from './vectorsComplex'
import type { Category, Formula, Level } from './types'

export * from './types'

export const FORMULAS: Formula[] = [...algebra, ...analytic, ...trig, ...sequences, ...calculus, ...probability, ...geometry, ...vectors, ...complexNumbers]
export const CATEGORIES: Category[] = ['algebra', 'analytic', 'trig', 'sequences', 'calculus', 'probability', 'geometry', 'vectors', 'complex', 'custom']
export const LEVELS: Level[] = ['3', '4', '5', 'ext']

const names = (f: Formula) => new Set(f.vars.map((v) => v.name))

export function formulaLatex(f: Formula): string {
  if (f.latex) return f.latex
  const n = parse(f.equation ?? f.insert ?? '', names(f)).node
  return n ? toLatex(n) : ''
}

/** Rewrites variables as blanks: "S = a h/2" becomes "{a}{h}/2". */
export function formulaTemplate(f: Formula): string {
  if (f.insert) return f.insert
  const vars = names(f)
  const root = parse(f.equation ?? '', vars).node
  if (!root) return ''
  const blank = (n: Node): Node => {
    if (n.type === 'var') return vars.has(n.name) ? { type: 'slot', name: n.name, span: n.span } : n
    if (n.type === 'bin' || n.type === 'rel') return { ...n, l: blank(n.l), r: blank(n.r) } as Node
    if ('arg' in n) return { ...n, arg: blank(n.arg) }
    if (n.type === 'call') return { ...n, args: n.args.map(blank) }
    return n
  }
  // "S = …" is only useful as something to compute, so insert the right-hand side.
  return print(blank(root.type === 'rel' && root.l.type === 'var' ? root.r : root))
}

/** Case- and niqqud-insensitive search over titles, descriptions, tags and variable names in both languages. */
export function searchFormulas(list: readonly Formula[], query: string, level: Level | null, category: Category | null): Formula[] {
  const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f\u0591-\u05c7]/g, '')
  const words = norm(query).split(/\s+/).filter(Boolean)
  return list.filter((f) => {
    if (level && !f.levels.includes(level)) return false
    if (category && f.category !== category) return false
    if (!words.length) return true
    const hay = norm([f.title.en, f.title.he, f.desc.en, f.desc.he, f.category, ...(f.tags ?? []), ...f.vars.flatMap((v) => [v.en, v.he])].join(' '))
    return words.every((w) => hay.includes(w))
  })
}
