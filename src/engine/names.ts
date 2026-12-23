import { walk, type Node } from './ast'

export const GREEK: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', epsilon: 'ε', theta: 'θ', lambda: 'λ',
  mu: 'μ', rho: 'ρ', sigma: 'σ', Sigma: 'Σ', tau: 'τ', omega: 'ω', Omega: 'Ω', phi: 'φ', pi: 'π', infinity: '∞',
}

export interface ConstantInfo { name: string; value: number; latex: string; en: string; he: string }

export const CONSTANTS: ConstantInfo[] = [
  { name: 'π', value: Math.PI, latex: '\\pi', en: 'Circumference ÷ diameter of any circle', he: 'היחס בין היקף מעגל לקוטרו' },
  { name: 'e', value: Math.E, latex: 'e', en: "Euler's number, the base of ln", he: 'מספר אוילר, בסיס הלוגריתם הטבעי' },
  { name: 'φ', value: (1 + Math.sqrt(5)) / 2, latex: '\\varphi', en: 'Golden ratio', he: 'יחס הזהב' },
  { name: '∞', value: Infinity, latex: '\\infty', en: 'Infinity (for limits and bounds)', he: 'אינסוף (לגבולות)' },
]
export const CONST_VALUES: Record<string, number> = Object.fromEntries(CONSTANTS.map((c) => [c.name, c.value]))
export const isConstant = (name: string): boolean => Object.hasOwn(CONST_VALUES, name)

/** [min args, max args] for every callable. */
export const FUNCTIONS: Record<string, [number, number]> = {
  sin: [1, 1], cos: [1, 1], tan: [1, 1], csc: [1, 1], sec: [1, 1], cot: [1, 1],
  arcsin: [1, 1], arccos: [1, 1], arctan: [1, 1], arccsc: [1, 1], arcsec: [1, 1], arccot: [1, 1],
  sinh: [1, 1], cosh: [1, 1], tanh: [1, 1], arsinh: [1, 1], arcosh: [1, 1], artanh: [1, 1],
  ln: [1, 1], log: [1, 2], exp: [1, 1], sqrt: [1, 1], cbrt: [1, 1], root: [2, 2],
  abs: [1, 1], sign: [1, 1], floor: [1, 1], ceil: [1, 1], round: [1, 2],
  nCr: [2, 2], nPr: [2, 2], gcd: [2, 9], lcm: [2, 9], min: [1, 99], max: [1, 99],
  mod: [2, 2], mean: [1, 99], sum: [4, 4], prod: [4, 4], int: [4, 4], deriv: [3, 3], lim: [3, 3],
  det: [1, 1], inv: [1, 1], transpose: [1, 1],
  re: [1, 1], im: [1, 1], arg: [1, 1], conj: [1, 1], cis: [1, 1],
  piecewise: [2, 21], normcdf: [1, 4], normpdf: [1, 3], binompdf: [3, 3], binomcdf: [3, 3],
}

export const FN_ALIASES: Record<string, string> = {
  asin: 'arcsin', acos: 'arccos', atan: 'arctan', acsc: 'arccsc', asec: 'arcsec', acot: 'arccot',
  cosec: 'csc', cotan: 'cot', tg: 'tan', ctg: 'cot', arctg: 'arctan',
  asinh: 'arsinh', acosh: 'arcosh', atanh: 'artanh', arcsinh: 'arsinh', arccosh: 'arcosh', arctanh: 'artanh',
  log10: 'log', log2: 'log2', '√': 'sqrt', '∛': 'cbrt', nthroot: 'root', ncr: 'nCr', npr: 'nPr',
  integral: 'int', derivative: 'deriv', limit: 'lim', average: 'mean', sgn: 'sign', '∑': 'sum', '∏': 'prod', '∫': 'int',
}

export const TRIG = new Set(['sin', 'cos', 'tan', 'csc', 'sec', 'cot'])
export const INV_TRIG = new Set(['arcsin', 'arccos', 'arctan', 'arccsc', 'arcsec', 'arccot'])

export const resolveFn = (name: string): string | null => {
  const n = Object.hasOwn(FN_ALIASES, name) ? FN_ALIASES[name] : name
  return n === 'log2' || Object.hasOwn(FUNCTIONS, n) ? n : null
}

/** Letters used as the running variable inside sum/int/deriv etc. */
export const BINDERS: Record<string, { body: number; variable: number }> = {
  sum: { body: 0, variable: 1 }, prod: { body: 0, variable: 1 },
  int: { body: 0, variable: 1 }, deriv: { body: 0, variable: 1 }, lim: { body: 0, variable: 1 },
}

/** Names that must be supplied from outside; excludes constants and bound variables. */
export function freeVars(n: Node, bound: ReadonlySet<string> = new Set(), out = new Set<string>()): Set<string> {
  if (n.type === 'var') {
    if (!isConstant(n.name) && !bound.has(n.name)) out.add(n.name)
    return out
  }
  if (n.type === 'call' && Object.hasOwn(BINDERS, n.fn)) {
    const b = BINDERS[n.fn]
    const bv = n.args[b.variable]
    const inner = bv?.type === 'var' ? new Set([...bound, bv.name]) : bound
    n.args.forEach((a, i) => {
      if (i !== b.variable) freeVars(a, i === b.body ? inner : bound, out)
    })
    return out
  }
  switch (n.type) {
    case 'bin': case 'rel': freeVars(n.l, bound, out); freeVars(n.r, bound, out); break
    case 'neg': case 'pos': case 'fact': case 'percent': case 'degree': case 'paren': case 'abs': freeVars(n.arg, bound, out); break
    case 'call': if (n.sub) freeVars(n.sub, bound, out); n.args.forEach((a) => freeVars(a, bound, out)); break
    case 'chain': n.parts.forEach((a) => freeVars(a, bound, out)); break
    case 'tuple': case 'list': n.items.forEach((a) => freeVars(a, bound, out)); break
    case 'matrix': n.rows.flat().forEach((a) => freeVars(a, bound, out)); break
  }
  return out
}

export function slotNames(n: Node): string[] {
  const s = new Set<string>()
  walk(n, (x) => { if (x.type === 'slot') s.add(x.name) })
  return [...s]
}
