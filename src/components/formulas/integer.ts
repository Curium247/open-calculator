import { walk, type RelNode } from '@/engine/ast'
import { compile } from '@/engine/compile'
import type { Env } from '@/engine/evaluate'
import { balance } from './weigh'

const SCAN = 5000

/**
 * Whole numbers that fit an equation, such as the k with P(X = k) = 0.0902. The solver compares the two
 * sides with a fixed tolerance of 1e-7, which fits any k when the probability itself is smaller than that.
 * Here the closest one counts, measured against the size of the numbers.
 * `hints` are values from elsewhere worth checking, `counts` the other whole numbers in the formula. Null when so many fit that the equation does not tell them apart.
 */
export function wholeSolutions(eq: RelNode, name: string, min: number, values: Record<string, number>, env: Env, hints: number[], counts: number[]): number[] | null {
  const [fl, fr] = [compile(eq.l, env.angle), compile(eq.r, env.angle)]
  const scope = { ...values }
  const gap = (x: number) => { scope[name] = x; return fl(scope) - fr(scope) }
  const near = new Map<number, number>()
  const look = (x: number) => {
    if (x < min || !Number.isSafeInteger(x) || near.has(x)) return
    const d = Math.abs(gap(x))
    if (d <= 1e-7 || d <= 1e-3 * Math.min(Math.abs(fl(scope)), Math.abs(fr(scope)))) near.set(x, d)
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
  const fits = [...near].sort((p, q) => p[1] - q[1]).slice(0, 200).flatMap(([x]) => {
    const b = balance(eq, name, x, values, env)
    // As before, a very small number may be typed with few digits.
    return b && !b.lost && (b.off <= 1e-7 || (b.off <= 1e-3 && Math.abs(b.l - b.r) <= 1e-7)) ? [{ x, off: b.off }] : []
  })
  const best = Math.min(...fits.map((f) => f.off))
  const found = fits.filter((f) => f.off <= best * (1 + 1e-6) + 1e-12).map((f) => f.x).sort((p, q) => p - q)
  return found.length > 6 ? null : found
}
