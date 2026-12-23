import { unparen, walk, type Node, type RelNode } from '@/engine/ast'
import { compile } from '@/engine/compile'
import type { Env } from '@/engine/evaluate'
import { exactGap, fromDigits, type Fraction } from './fraction'
import { balance, type Balance } from './weigh'

const SCAN = 5000

/** Something typed: 0.0902 stands for anything from 0.09015 to 0.09025, but 13983816 and 1/3 only for themselves. */
export interface Rounding {
  /** Half a unit of the last digit; 0 for an exact value. */
  half: number
  digits: number
  /** The number itself was typed, not worked out from 1/3 or √2. */
  plain: boolean
  /** Typed with fewer than three decimals and no exponent: 10.2 is a value of its own, 0.324 a rounded probability. */
  short?: boolean
  /**
   * For whole numbers that may be a rounded result. The app shows 829299924070.5 as 829299924071, so half a unit;
   * with zeros after the tenth digit, 829299924100, half a unit of that one.
   */
  padded?: number
  /** Exactly what was typed; as an ordinary number 9223372036854775808 keeps only 16 digits. */
  typed?: Fraction
}

/** `known` is true for text with a stored variable or Ans in it: those come from results shown with ten digits. */
export function roundingOf(text: string, value: number, known: boolean): Rounding {
  const m = /^\(*([-+]?)(\d*)\.?(\d*)(%?)\)*(?:e([-+]?\d+)|\*10\^\(?([-+]?\d+)\)?)?\)*$/i.exec(text.replace(/\s/g, ''))
  const plain = !!m || Number.isSafeInteger(value)
  if (value === 0) return { half: 0, digits: 0, plain }
  if (!m) return { half: known && !Number.isInteger(value) ? 0.5 * 10 ** (Math.floor(Math.log10(Math.abs(value))) - 9) : 0, digits: known ? 10 : 0, plain: plain || known }
  const [, sign, front, back, percent, e1, e2] = m
  const power = e1 ?? e2
  const unit = Number(power ?? 0) - back.length - (percent ? 2 : 0)
  const digits = (front + back).replace(/^0+/, '')
  const typed = fromDigits((sign === '-' ? '-' : '') + digits, unit)
  if (!back && power === undefined) return { half: 0, digits: 0, plain, typed, padded: percent ? 0 : /^\d{10}0+$/.test(digits) ? 0.5 * 10 ** (digits.length - 10) : /^\d{8,12}$/.test(digits) ? 0.5 : 0 }
  return { half: 0.5 * 10 ** unit, digits: digits.length, plain, typed, short: power === undefined && unit > -3 }
}

/**
 * Whole numbers that fit an equation, such as the k with P(X = k) = 0.0902. Exact numbers have to match
 * exactly: C(49, 6) is 13983816, so for 13983817 there is none. For rounded ones the closest counts, if it
 * is no further off than the digits that were left out, and has more digits than anyone would type.
 * `hints` are values from elsewhere worth checking, `counts` the other whole numbers in the formula. Null
 * when so many fit that the equation does not tell them apart.
 */
export function wholeSolutions(eq: RelNode, name: string, min: number, values: Record<string, number>, rounding: Record<string, Rounding>, env: Env, hints: number[], counts: number[]): number[] | null {
  const [fl, fr] = [compile(eq.l, env.angle), compile(eq.r, env.angle)]
  const scope = { ...values }
  const gap = (x: number) => { scope[name] = x; return fl(scope) - fr(scope) }
  const near = new Map<number, number>()
  const look = (x: number) => {
    if (x < min || !Number.isSafeInteger(x) || near.has(x)) return
    const d = Math.abs(gap(x))
    if (Number.isFinite(d)) near.set(x, d)
  }
  for (let x = min; x <= min + SCAN; x++) look(x)
  const large = counts.filter((v) => v > SCAN / 2 && v < 1e15)
  // Beyond that, answers lie close to a given number (k = n − 3), or where the sides cross.
  for (const v of large) for (let x = v - SCAN / 2; x <= v + SCAN / 2; x++) look(x)
  hints.forEach((h) => look(Math.round(h)))
  let choices = false
  walk(eq, (n) => { if (n.type === 'call' || n.type === 'fact') choices = true })
  // Between two far-apart n, nCr would count through every k in between.
  if (!choices || !counts.some((v) => v > 1100)) {
    for (let a = min + SCAN, da = gap(a); a < 1e15; ) {
      const b = Math.round(a * 1.3), db = gap(b)
      if (da * db <= 0) {
        let [lo, hi] = [a, b]
        while (hi - lo > 1) { const m = Math.floor((lo + hi) / 2); if (gap(m) * da > 0) lo = m; else hi = m }
        look(lo); look(hi)
      }
      a = b; da = db
    }
  }
  // The result, standing alone on one side, may be rounded as typed. Other numbers are usually meant exactly,
  // d = 0.5 say; only with many digits do they look like a copied result.
  const isResult = (n: Node) => { const u = unparen(n); return u.type === 'var' && Object.hasOwn(rounding, u.name) ? u.name : undefined }
  const left = isResult(eq.l), result = left ?? isResult(eq.r)
  // With plain numbers there is no need to trust rounded arithmetic: C(102, 12) has 16 digits.
  const plain = Object.values(rounding).every((r) => r.plain)
  const exact = { ...values, ...Object.fromEntries(Object.entries(rounding).flatMap(([k, r]) => (r.typed ? [[k, r.typed]] : []))) }
  const closest = [...near].sort((p, q) => p[1] - q[1]).slice(0, 60).map(([x]) => x)
  const fitting = (padded: boolean): number[] => {
    const halfOf = (k: string) => (padded && k === result ? rounding[k].padded ?? 0 : rounding[k].half)
    const rounded = Object.keys(rounding).filter((k) => halfOf(k) > 0 && (k === result || rounding[k].digits >= 8))
    const allowed = (x: number) => rounded.reduce((sum, k) => {
      if (k === result) return sum + halfOf(k)
      const moved = [-halfOf(k), halfOf(k)].map((h) => { scope[k] = values[k] + h; return gap(x) })
      scope[k] = values[k]
      return sum + Math.abs(moved[1] - moved[0]) / 2
    }, 0) * (1 + 1e-9)
    /** The result for this x would not have been rounded to what was typed. */
    const unlikely = (x: number, b: Balance) => {
      if (!result) return false
      const value = left ? b.r : b.l
      const is = (y: number) => {
        const off = plain ? exactGap(eq, { ...exact, [name]: x, [result]: y }) : null
        return off === null ? Math.abs(value - y) <= b.dust : off === 0
      }
      // Nothing else is rounded, so the result itself says which whole number it is shown as: 59.51 is 60, never 59.
      if (padded && halfOf(result) === 0.5 && rounded.length === 1 && Math.abs(value - values[result]) > 0.5 + 1e-15 * Math.abs(value)) return true
      // Whole results are shown in full, and 10.25 is short enough to be typed as it is: 10.2 is another number.
      return padded ? is(Math.round(value)) : !!rounding[result].short && is(Number(value.toPrecision(8)))
    }
    const fits = closest.flatMap((x) => {
      const sure = plain ? exactGap(eq, { ...exact, [name]: x }) : null
      if (sure === 0) return [{ x, gap: 0, most: 0 }]
      if (sure !== null && !rounded.length) return []
      const b = balance(eq, name, x, values, env)
      if (!b) return []
      // 0.30000000000000004, pasted with every digit, carries the machine's own rounding as well.
      if (sure !== null) return sure <= b.dust || (sure <= allowed(x) + b.dust && !unlikely(x, b)) ? [{ x, gap: sure, most: sure }] : []
      return !b.lost && (b.gap === 0 || (b.gap <= allowed(x) && !unlikely(x, b))) ? [{ x, gap: b.gap, most: Math.abs(b.l - b.r) + b.dust }] : []
    })
    // Two that are equally close, such as k and n − k for p = 0.5, both count.
    const best = Math.min(...fits.map((f) => f.most))
    return fits.filter((f) => f.gap <= best).map((f) => f.x).sort((p, q) => p - q)
  }
  let found = fitting(false)
  if (!found.length && result && rounding[result].padded) found = fitting(true)
  return found.length > 6 ? null : found
}
