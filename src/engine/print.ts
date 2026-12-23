import type { Node } from './ast'

const prec = (n: Node): number => {
  switch (n.type) {
    case 'rel': case 'chain': case 'list': return 0
    case 'bin': return n.op === '+' || n.op === '-' ? 1 : n.op === '^' ? 4 : 2
    case 'neg': case 'pos': return 3
    case 'num': return n.value < 0 ? 3 : 5
    default: return 5
  }
}

/** AST → source text that parses back to an equivalent tree. */
export function print(n: Node): string {
  const wrap = (c: Node, min: number) => (prec(c) < min ? `(${print(c)})` : print(c))
  switch (n.type) {
    // "1e-7" would read as 1·e − 7; a capital E is always scientific notation.
    case 'num': return n.raw.replace('e', 'E')
    case 'var': return n.name
    case 'slot': return `{${n.name}}`
    case 'hole': return ''
    case 'paren': return `(${print(n.arg)})`
    case 'abs': return `abs(${print(n.arg)})`
    case 'neg': return `-${wrap(n.arg, 3)}`
    case 'pos': return `+${wrap(n.arg, 3)}`
    case 'fact': return `${wrap(n.arg, 5)}!`
    case 'percent': return `${wrap(n.arg, 5)}%`
    case 'degree': return `${wrap(n.arg, 5)}°`
    case 'bin': {
      const p = prec(n)
      if (n.op === '^') return `${wrap(n.l, 5)}^${prec(n.r) < 5 ? `(${print(n.r)})` : print(n.r)}`
      const l = wrap(n.l, p)
      const r = n.r.type === 'pos' ? `(${print(n.r)})` : n.op === '-' || n.op === '/' || n.op === 'mod' ? wrap(n.r, p + 1) : n.r.type === 'neg' ? `(${print(n.r)})` : wrap(n.r, p + (n.r.type === 'bin' && n.op === '*' && (n.r.op === '/' || n.r.op === 'mod') ? 1 : 0))
      if (n.op === 'mod') return `${l} mod ${r}`
      if (n.op === '*') {
        // 2x and 2(x+1) read naturally; anything ambiguous keeps an explicit sign.
        return /(?:^|[^\w.])[\d.]+$|\)$/.test(l) && /^(\(|[a-zA-Zα-ω√])/.test(r) && !/^(e|E|mod\b)/.test(r) ? `${l}${r}` : `${l}*${r}`
      }
      return `${l}${n.op}${r}`
    }
    case 'call': {
      const fn = n.sub ? `${n.fn}_${n.sub.type === 'num' || n.sub.type === 'var' ? print(n.sub) : `(${print(n.sub)})`}` : n.fn
      return `${fn}(${n.args.map(print).join(', ')})`
    }
    case 'rel': return `${print(n.l)} ${n.op} ${print(n.r)}`
    case 'chain': return n.parts.map((p, i) => (i ? '' : print(p.l)) + ` ${p.op} ${print(p.r)}`).join('')
    case 'tuple': return `(${n.items.map(print).join(', ')})`
    case 'list': return n.items.map(print).join(', ')
    case 'matrix': return `[${n.rows.map((r) => r.map(print).join(', ')).join('; ')}]`
  }
}
