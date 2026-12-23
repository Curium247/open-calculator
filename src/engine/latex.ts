import { unparen, type Node, type Span } from './ast'
import { TRIG } from './names'

const GREEK_TEX: Record<string, string> = {
  α: '\\alpha', β: '\\beta', γ: '\\gamma', δ: '\\delta', Δ: '\\Delta', ε: '\\varepsilon', θ: '\\theta', λ: '\\lambda',
  μ: '\\mu', ρ: '\\rho', σ: '\\sigma', Σ: '\\Sigma', τ: '\\tau', ω: '\\omega', Ω: '\\Omega', φ: '\\varphi', π: '\\pi', '∞': '\\infty',
}

export function nameLatex(name: string): string {
  const m = /^([A-Za-z\u0391-\u03c9∞]+?)(?:_([A-Za-z0-9]+)|(\d+))?$/.exec(name)
  const base = m?.[1] ?? name
  const sub = m?.[2] ?? m?.[3]
  const b = Object.hasOwn(GREEK_TEX, base) ? GREEK_TEX[base] : (base.length > 1 ? `\\mathrm{${base}}` : base)
  return sub ? `${b}_{${sub}}` : `${b} `.trimEnd() + (b.startsWith('\\') && !b.endsWith('}') ? ' ' : '')
}

const REL_TEX: Record<string, string> = { '=': '=', '<': '<', '>': '>', '<=': '\\le', '>=': '\\ge', '!=': '\\ne' }
const NATIVE = new Set(['sin', 'cos', 'tan', 'csc', 'sec', 'cot', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'ln', 'log', 'exp', 'min', 'max', 'gcd', 'det'])

const prec = (n: Node): number => {
  switch (n.type) {
    case 'rel': case 'chain': case 'list': return 0
    case 'bin': return n.op === '+' || n.op === '-' ? 1 : n.op === '^' ? 4 : n.op === '/' ? 3 : 2
    case 'neg': case 'pos': return 1.5
    // 1.5E3 is drawn as a product, 1.5 × 10³.
    case 'num': return /e/i.test(n.raw) ? 2 : 5
    case 'call': return ['sum', 'prod', 'int', 'lim'].includes(n.fn) ? 1.5 : n.fn === 'inv' || n.fn === 'transpose' ? 4 : 5
    default: return 5
  }
}

export type TokenKind = 'num' | 'var' | 'op' | 'rel' | 'sign' | 'slot' | 'hole' | 'fn' | 'paren'

/**
 * AST → LaTeX. With `interactive`, every editable piece is wrapped in \htmlData
 * carrying its source range, which is what makes rendered equations clickable.
 */
export function toLatex(root: Node, interactive = false): string {
  const tag = (kind: TokenKind, span: Span, tex: string, extra = ''): string =>
    interactive && (span.end > span.start || kind === 'hole') ? `\\htmlData{k=${kind},s=${span.start},e=${span.end}${extra}}{${tex}}` : tex

  const fnTex = (fn: string) => (NATIVE.has(fn) ? `\\${fn}` : fn === 'arsinh' || fn === 'arcosh' || fn === 'artanh' ? `\\operatorname{${fn}}` : `\\operatorname{${fn}}`)
  const wrap = (n: Node, min: number): string => (prec(n) < min ? `\\left(${tx(n)}\\right)` : tx(n))
  const bare = (n: Node): string => (n.type === 'paren' && n.closed ? bare(n.arg) : tx(n))
  const startsNumeric = (n: Node): boolean =>
    n.type === 'num' ? true : n.type === 'bin' ? startsNumeric(n.l) && (n.op !== '/' || startsNumeric(n.r)) : n.type === 'fact' || n.type === 'percent' || n.type === 'degree' ? startsNumeric(n.arg) : false
  /** Ends in a function written without brackets, as in "sin x"; whatever follows would look like part of its argument. */
  const openEnded = (n: Node): boolean =>
    n.type === 'call' ? !n.parens && !['sqrt', 'cbrt', 'abs', 'floor', 'ceil', 'conj'].includes(n.fn) : n.type === 'bin' ? (n.op === '*' || n.op === 'mod') && openEnded(n.r) : n.type === 'neg' || n.type === 'pos' ? openEnded(n.arg) : false
  const startsScientific = (n: Node): boolean => (n.type === 'num' ? prec(n) < 5 : n.type === 'bin' && startsScientific(n.l))
  const leading = (n: Node): string => (openEnded(n) || (n.type === 'bin' && n.op === 'mod') ? `\\left(${tx(n)}\\right)` : wrap(n, 2))
  const isMinusOne = (n: Node): boolean => { const u = unparen(n); return u.type === 'neg' && u.arg.type === 'num' && u.arg.value === 1 }

  function tx(n: Node): string {
    switch (n.type) {
      case 'num': {
        const m = /^(.*?)e([+-]?\d+)$/i.exec(n.raw)
        return tag('num', n.span, m ? `${m[1]}\\times 10^{${Number(m[2])}}` : n.raw)
      }
      case 'var': return tag('var', n.span, nameLatex(n.name))
      case 'slot': return tag('slot', n.span, `\\,\\boxed{${n.name ? nameLatex(n.name) : '\\phantom{0}'}}\\,`)
      case 'hole': return tag('hole', n.span, '\\square')
      case 'paren':
        return n.closed ? `\\left(${tx(n.arg)}\\right)` : `${tag('paren', { start: n.span.start, end: n.span.start + 1 }, '(')}${tx(n.arg)}`
      case 'abs': return `\\left|${tx(n.arg)}\\right|`
      case 'neg': case 'pos': return `${tag('sign', n.opSpan, n.type === 'neg' ? '-' : '+')}${wrap(n.arg, 2)}`
      case 'fact': return `${wrap(n.arg, 5)}!`
      case 'percent': return `${wrap(n.arg, 5)}\\%`
      case 'degree': return `{${wrap(n.arg, 5)}}^{\\circ}`
      case 'bin': {
        const op = (s: string) => `\\mathbin{${tag('op', n.opSpan, s)}}`
        switch (n.op) {
          case '+': return `${tx(n.l)}${op('+')}${wrap(n.r, 1.5)}`
          case '-': return `${tx(n.l)}${op('-')}${wrap(n.r, 2)}`
          case 'mod': return `${leading(n.l)}${op('\\bmod')}${wrap(n.r, 3)}`
          case '/': return `\\frac{${bare(n.l)}}{${bare(n.r)}}`
          case '*': {
            const [l, r] = [leading(n.l), wrap(n.r, 2)]
            const silent = n.implicit || n.opSpan.end === 0
            if (silent && !startsNumeric(n.r)) return `${l}${r}`
            return `${l}${silent ? '\\cdot ' : op(startsNumeric(n.r) ? '\\times' : '\\cdot')}${r}`
          }
          case '^': {
            const e = bare(n.r)
            // sin⁻¹ means arcsin, so 1/sin(x) keeps its exponent on the outside.
            if (n.l.type === 'call' && !isMinusOne(n.r) && (TRIG.has(n.l.fn) || n.l.fn === 'ln' || n.l.fn === 'log') && !n.l.sub) return callTex(n.l, e)
            return `{${wrap(n.l, 5)}}^{${e}}`
          }
        }
        break
      }
      case 'call': return callTex(n)
      case 'rel': return `${tx(n.l)}\\mathrel{${tag('rel', n.opSpan, REL_TEX[n.op])}}${tx(n.r)}`
      case 'chain': return n.parts.map((p, i) => `${i ? '' : tx(p.l)}\\mathrel{${tag('rel', p.opSpan, REL_TEX[p.op])}}${tx(p.r)}`).join('')
      case 'tuple': return `\\left(${n.items.map(tx).join(',\\,')}\\right)`
      case 'list': return n.items.map(tx).join(',\\;')
      case 'matrix': return `\\begin{bmatrix}${n.rows.map((r) => r.map(tx).join('&')).join('\\\\[0.35em]')}\\end{bmatrix}`
    }
  }

  function callTex(n: Extract<Node, { type: 'call' }>, exponent = ''): string {
    const { fn, args } = n
    const a = args[0]
    const at = (i: number) => (args[i] ? bare(args[i]) : '\\square')
    const body = () => wrap(a, 1.4)
    switch (fn) {
      case 'sqrt': return `\\sqrt{${bare(a)}}`
      case 'cbrt': return `\\sqrt[3]{${bare(a)}}`
      case 'root': return `\\sqrt[${at(1)}]{${bare(a)}}`
      case 'abs': return `\\left|${bare(a)}\\right|`
      case 'floor': return `\\left\\lfloor ${bare(a)}\\right\\rfloor `
      case 'ceil': return `\\left\\lceil ${bare(a)}\\right\\rceil `
      case 'conj': return `\\overline{${bare(a)}}`
      case 'nCr': return `\\binom{${at(0)}}{${at(1)}}`
      case 'nPr': return `P\\left(${at(0)},${at(1)}\\right)`
      case 'sum': return `\\sum_{${at(1)}=${at(2)}}^{${at(3)}}${body()}`
      case 'prod': return `\\prod_{${at(1)}=${at(2)}}^{${at(3)}}${body()}`
      case 'int': return `\\int_{${at(2)}}^{${at(3)}}${body()}\\,d${at(1)}`
      case 'lim': return `\\lim_{${at(1)}\\to ${at(2)}}${body()}`
      case 'deriv': return `\\left.\\frac{d}{d${at(1)}}\\left(${bare(a)}\\right)\\right|_{${at(1)}=${at(2)}}`
      case 'transpose': return `{${wrap(a, 5)}}^{T}`
      case 'inv': return `{${wrap(a, 5)}}^{-1}`
      case 'piecewise': {
        const rows: string[] = []
        for (let i = 0; i < args.length; i += 2) {
          rows.push(i + 1 < args.length ? `${tx(args[i + 1])}&${tx(args[i])}` : `${tx(args[i])}&\\text{otherwise}`)
        }
        return `\\begin{cases}${rows.join('\\\\')}\\end{cases}`
      }
    }
    const head = `${tag('fn', n.fnSpan, fnTex(fn))}${n.sub ? `_{${bare(n.sub)}}` : fn === 'log' && args[1] ? `_{${at(1)}}` : ''}${exponent ? `^{${exponent}}` : ''}`
    const inner = (fn === 'log' && args[1] ? [args[0]] : args).map(tx).join(',\\,')
    // A bracketed 1.5 × 10³ at the front would look like the whole argument.
    return n.parens || startsScientific(args[0]) ? `${head}\\mathopen{}\\left(${inner}\\right)` : `${head}\\,${inner}`
  }

  return tx(root)
}
