import { print } from '@/engine/print'
import { parse } from '@/engine/parser'
import { toLatex } from '@/engine/latex'
import type { Node } from '@/engine/ast'
import { BINDERS } from '@/engine/names'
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
  const blank = (n: Node, bound = ''): Node => {
    if (n.type === 'var') return vars.has(n.name) && n.name !== bound ? { type: 'slot', name: n.name, span: n.span } : n
    if (n.type === 'bin' || n.type === 'rel') return { ...n, l: blank(n.l, bound), r: blank(n.r, bound) } as Node
    if ('arg' in n) return { ...n, arg: blank(n.arg, bound) }
    if (n.type === 'call') {
      // The running variable of a sum or integral stays a letter.
      const binder = Object.hasOwn(BINDERS, n.fn) ? BINDERS[n.fn] : null
      const running = binder ? n.args[binder.variable] : null
      const args = n.args.map((a, i) => (i === binder?.variable ? a : blank(a, i === binder?.body && running?.type === 'var' ? running.name : bound)))
      // log_a(x) has a place for the base in its log(x, a) form.
      const sub = n.sub && blank(n.sub, bound)
      return sub && sub !== n.sub ? { ...n, sub: undefined, args: [...args, sub] } : { ...n, args }
    }
    return n
  }
  // "S = …" is only useful as something to compute, so insert the right-hand side.
  return print(blank(root.type === 'rel' && root.l.type === 'var' ? root.r : root))
}

/** Case- and niqqud-insensitive search over titles, descriptions, tags and variable names in both languages. */
export function searchFormulas(list: readonly Formula[], query: string, level: Level | null, category: Category | null): Formula[] {
  // Hyphens, the Hebrew maqaf and dashes all count as a space, and curly quotes as straight ones.
  const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u05be\u2010-\u2015-]/g, ' ').replace(/[\u2018\u2019\u05f3]/g, "'").replace(/[\u201c\u201d\u05f4]/g, '"').replace(/[\u0300-\u036f\u0591-\u05c7]/g, '')
  // Words joined by a hyphen stay together: "ה־n" must not match every text with an ה and an n in it.
  const words = query.split(/\s+/).map((w) => norm(w).trim().replace(/\s+/g, ' ')).filter(Boolean)
  return list.filter((f) => {
    if (level && !f.levels.includes(level)) return false
    if (category && f.category !== category) return false
    if (!words.length) return true
    const hay = norm([f.title.en, f.title.he, f.desc.en, f.desc.he, f.category, ...(f.tags ?? []), ...f.vars.flatMap((v) => [v.en, v.he])].join(' '))
    return words.every((w) => hay.includes(w))
  })
}
