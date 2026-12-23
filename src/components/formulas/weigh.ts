import type { Node, RelNode } from '@/engine/ast'
import { evaluate, type Env } from '@/engine/evaluate'

/** The value of an expression, and how far it can be trusted. */
interface Weighed {
  value: number
  /** The largest amount added or subtracted on the way; what is left after 0.3 − 3·0.1 is only rounding of 0.3. */
  size: number
  /** A factor became 0 only because it is smaller than any number the machine can hold: 0.01^200. */
  lost: boolean
}

function weigh(n: Node, env: Env): Weighed {
  if (n.type === 'paren' || n.type === 'pos') return weigh(n.arg, env)
  if (n.type === 'neg') { const a = weigh(n.arg, env); return { ...a, value: -a.value } }
  const value = evaluate(n, env)
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new RangeError('not a finite number')
  const own = { value, size: Math.abs(value), lost: false }
  if (n.type !== 'bin') return own
  const [l, r] = [weigh(n.l, env), weigh(n.r, env)]
  const lost = l.lost || r.lost
  if (n.op === '+' || n.op === '-') return { value, size: Math.max(l.size, r.size), lost }
  const vanished = Math.abs(value) < 1e-300 && l.value !== 0 && (n.op === '*' ? r.value !== 0 : true)
  if (n.op === '*') return { value, size: l.size * r.size, lost: lost || vanished }
  if (n.op === '/') return { value, size: l.size / Math.abs(r.value), lost: lost || vanished }
  return { ...own, lost: lost || vanished }
}

export interface Balance { l: number; r: number; lost: boolean; /** Difference of the sides beyond rounding, relative to them. */ off: number }

/** Compares both sides of an equation with the unknown set to x; null where they are undefined. */
export function balance(eq: RelNode, name: string, x: number, values: Record<string, number>, env: Env): Balance | null {
  try {
    const at: Env = { ...env, vars: { ...values, [name]: x }, exact: {}, broken: {} }
    const [l, r] = [weigh(eq.l, at), weigh(eq.r, at)]
    const gap = Math.max(0, Math.abs(l.value - r.value) - 1e-14 * Math.max(l.size, r.size))
    return { l: l.value, r: r.value, lost: l.lost || r.lost, off: gap === 0 ? 0 : gap / Math.max(Math.abs(l.value), Math.abs(r.value)) }
  } catch { return null }
}
