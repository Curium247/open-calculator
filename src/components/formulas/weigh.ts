import type { Node, RelNode } from '@/engine/ast'
import { evaluate, type Env } from '@/engine/evaluate'

const EPS = 2 ** -52
const exact = (...xs: number[]) => xs.every(Number.isSafeInteger)

/** The value of an expression, and how far it can be trusted. */
interface Weighed {
  value: number
  /** How far rounding inside the machine can have moved it. Whole numbers below 2^53 are exact. */
  dust: number
  /** A factor became 0 only because it is smaller than any number the machine can hold: 0.01^200. */
  lost: boolean
}

function weigh(n: Node, env: Env): Weighed {
  if (n.type === 'paren' || n.type === 'pos') return weigh(n.arg, env)
  if (n.type === 'neg') { const a = weigh(n.arg, env); return { ...a, value: -a.value } }
  const value = evaluate(n, env)
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new RangeError('not a finite number')
  const own = Math.abs(value) * EPS
  if (n.type === 'call' && n.fn === 'nCr') {
    // Built up in up to k steps, each exact while the products stay below 2^53.
    const [a, b] = n.args.map((x) => weigh(x, env).value)
    return { value, dust: exact(value * a) ? 0 : 2 * Math.min(b, Math.abs(a - b)) * own, lost: false }
  }
  if (n.type !== 'bin') return { value, dust: exact(value) && n.type !== 'call' ? 0 : 4 * own, lost: false }
  const [l, r] = [weigh(n.l, env), weigh(n.r, env)]
  const [x, y] = [Math.abs(l.value), Math.abs(r.value)]
  const whole = exact(l.value, r.value, value) && l.dust + r.dust === 0
  const lost = l.lost || r.lost
  const vanished = Math.abs(value) < 1e-300 && x !== 0 && (n.op !== '*' || y !== 0)
  switch (n.op) {
    case '+': case '-': return { value, dust: whole ? 0 : l.dust + r.dust + own, lost }
    case '*': return { value, dust: whole ? 0 : x * r.dust + y * l.dust + own, lost: lost || vanished }
    case '/': return { value, dust: whole ? 0 : (l.dust + (x / y) * r.dust) / y + own, lost: lost || vanished }
    default: return { value, dust: whole ? 0 : Math.abs(value) * (x ? (y * l.dust) / x + Math.abs(Math.log(x)) * r.dust : 0) + 4 * own, lost: lost || vanished }
  }
}

export interface Balance { l: number; r: number; lost: boolean; /** Difference of the sides that rounding inside the machine cannot explain, and how much it can. */ gap: number; dust: number }

/** Compares both sides of an equation with the unknown set to x; null where they are undefined. */
export function balance(eq: RelNode, name: string, x: number, values: Record<string, number>, env: Env): Balance | null {
  try {
    const at: Env = { ...env, vars: { ...values, [name]: x }, exact: {}, broken: {} }
    const [l, r] = [weigh(eq.l, at), weigh(eq.r, at)]
    const dust = 2 * (l.dust + r.dust)
    return { l: l.value, r: r.value, lost: l.lost || r.lost, dust, gap: Math.max(0, Math.abs(l.value - r.value) - dust) }
  } catch { return null }
}
