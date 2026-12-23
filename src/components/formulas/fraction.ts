import type { Node, RelNode } from '@/engine/ast'

/** A fraction of whole numbers of any length. Not reduced; the denominator is positive. */
export interface Fraction { n: bigint; d: bigint }

/** Beyond this many digits the working would take noticeable time. */
const DIGITS = 20000

/** The number as it is written: 0.37 is 37/100. */
function fromNumber(x: number): Fraction {
  const [, sign, front, back = '', e = '0'] = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(String(x))!
  return fromDigits(sign + front + back, Number(e) - back.length)
}

/** Digits times a power of ten: '-1025' and -2 for −10.25. */
export function fromDigits(digits: string, power: number): Fraction {
  const n = BigInt(digits)
  return power < 0 ? { n, d: 10n ** BigInt(-power) } : { n: n * 10n ** BigInt(power), d: 1n }
}

/** Exact value of the kinds of expression our whole-number formulas are made of; null for anything else. */
function exactly(node: Node, vars: Record<string, number | Fraction>): Fraction | null {
  switch (node.type) {
    case 'num': return fromNumber(node.value)
    case 'var': {
      const v = Object.hasOwn(vars, node.name) ? vars[node.name] : null
      return typeof v === 'number' ? fromNumber(v) : v
    }
    case 'paren': case 'pos': return exactly(node.arg, vars)
    case 'neg': { const a = exactly(node.arg, vars); return a && { n: -a.n, d: a.d } }
    case 'call': {
      if (node.fn !== 'nCr') return null
      const [a, b] = node.args.map((x) => exactly(x, vars))
      if (!a || !b || a.d !== 1n || b.d !== 1n || a.n < 0n || b.n < 0n) return null
      if (b.n > a.n) return { n: 0n, d: 1n }
      const steps = b.n < a.n - b.n ? b.n : a.n - b.n
      if (steps > 1100n) return null
      let n = 1n
      for (let i = 1n; i <= steps; i++) n = (n * (a.n - steps + i)) / i
      return { n, d: 1n }
    }
    case 'bin': {
      const [a, b] = [exactly(node.l, vars), exactly(node.r, vars)]
      if (!a || !b) return null
      switch (node.op) {
        case '+': return { n: a.n * b.d + b.n * a.d, d: a.d * b.d }
        case '-': return { n: a.n * b.d - b.n * a.d, d: a.d * b.d }
        case '*': return { n: a.n * b.n, d: a.d * b.d }
        case '/': return b.n === 0n ? null : b.n > 0n ? { n: a.n * b.d, d: a.d * b.n } : { n: -a.n * b.d, d: -a.d * b.n }
        case '^': {
          if (b.d !== 1n || b.n < 0n || (b.n === 0n && a.n === 0n)) return null
          if (b.n > BigInt(DIGITS) || (a.n.toString().length + a.d.toString().length) * Number(b.n) > DIGITS) return null
          return { n: a.n ** b.n, d: a.d ** b.n }
        }
        default: return null
      }
    }
    default: return null
  }
}

function toNumber({ n, d }: Fraction): number {
  if (n === 0n) return 0
  // Scale so that the whole part of the quotient carries more digits than a number can hold.
  const shift = 80 - 4 * (n.toString(16).length - d.toString(16).length)
  const q = Number(shift > 0 ? (n << BigInt(shift)) / d : n / (d << BigInt(-shift)))
  return Math.max(Number.MIN_VALUE, q * 2 ** (-shift / 2) * 2 ** (-shift / 2))
}

/** How far apart the two sides are, with no rounding on the way: 0 only when they are equal. Null when that cannot be worked out. */
export function exactGap(eq: RelNode, vars: Record<string, number | Fraction>): number | null {
  const [l, r] = [exactly(eq.l, vars), exactly(eq.r, vars)]
  if (!l || !r) return null
  const n = l.n * r.d - r.n * l.d
  return toNumber({ n: n < 0n ? -n : n, d: l.d * r.d })
}
