import { unparen, walk, type RelNode } from '@/engine/ast'
import { compile } from '@/engine/compile'
import type { Env } from '@/engine/evaluate'
import { exactGap } from './fraction'
import { balance } from './weigh'

const SCAN = 5000

/** Something typed: 0.0902 stands for anything from 0.09015 to 0.09025, but 13983816 and 1/3 only for themselves. */
export interface Rounding { /** Half a unit of the last digit; 0 for an exact value. */ half: number; digits: number; /** The number itself was typed, not worked out from 1/3 or √2. */ plain: boolean }

/** `known` is true for text with a stored variable or Ans in it: those come from results shown with ten digits. */
export function roundingOf(text: string, value: number, known: boolean): Rounding {
  const m = /^\(*[-+]?(\d*)\.?(\d*)(%?)\)*(?:e([-+]?\d+)|\*10\^\(?([-+]?\d+)\)?)?\)*$/i.exec(text.replace(/\s/g, ''))
  const plain = !!m || Number.isSafeInteger(value)
  if (value === 0) return { half: 0, digits: 0, plain }
  if (!m) return { half: known && !Number.isInteger(value) ? 0.5 * 10 ** (Math.floor(Math.log10(Math.abs(value))) - 9) : 0, digits: known ? 10 : 0, plain: plain || known }
  const [, front, back, percent, e1, e2] = m
  const power = e1 ?? e2
  if (!back && power === undefined) return { half: 0, digits: 0, plain }
  return { half: 0.5 * 10 ** (Number(power ?? 0) - back.length - (percent ? 2 : 0)), digits: (front + back).replace(/^0+/, '').length, plain }
}

/**
 * Whole numbers that fit an equation, such as the k with P(X = k) = 0.0902. Exact numbers have to match
 * exactly: C(49, 6) is 13983816, so for 13983817 there is none. For rounded ones the closest counts, if it
 * is no further off than the digits that were left out.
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
  const alone = [eq.l, eq.r].flatMap((n) => { const u = unparen(n); return u.type === 'var' ? [u.name] : [] })
  const rounded = Object.entries(rounding).filter(([k, { half, digits }]) => half > 0 && (alone.includes(k) || digits >= 8))
  const allowed = (x: number) => rounded.reduce((sum, [k, { half }]) => {
    if (alone.includes(k)) return sum + half
    const moved = [-half, half].map((h) => { scope[k] = values[k] + h; return gap(x) })
    scope[k] = values[k]
    return sum + Math.abs(moved[1] - moved[0]) / 2
  }, 0) * (1 + 1e-9)
  // With plain numbers there is no need to trust rounded arithmetic: C(102, 12) has 16 digits.
  const plain = Object.values(rounding).every((r) => r.plain)
  const fits = [...near].sort((p, q) => p[1] - q[1]).slice(0, 60).flatMap(([x]) => {
    const sure = plain ? exactGap(eq, { ...values, [name]: x }) : null
    const b = sure === 0 || (sure !== null && !rounded.length) ? null : balance(eq, name, x, values, env)
    // 0.30000000000000004, pasted with every digit, carries the machine's own rounding as well.
    if (sure !== null) return sure === 0 || (rounded.length && sure <= allowed(x) + (b?.dust ?? 0)) ? [{ x, gap: sure, most: sure }] : []
    return b && !b.lost && (b.gap === 0 || b.gap <= allowed(x)) ? [{ x, gap: b.gap, most: Math.abs(b.l - b.r) + b.dust }] : []
  })
  // Two that are equally close, such as k and n − k for p = 0.5, both count.
  const best = Math.min(...fits.map((f) => f.most))
  const found = fits.filter((f) => f.gap <= best).map((f) => f.x).sort((p, q) => p - q)
  return found.length > 6 ? null : found
}
