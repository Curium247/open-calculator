import type { AngleMode } from './exact'

export type Fn1 = (x: number) => number

export const toRad: Record<AngleMode, number> = { DEG: Math.PI / 180, RAD: 1, GRAD: Math.PI / 200 }
const QUARTER: Record<AngleMode, number> = { DEG: 90, RAD: Math.PI / 2, GRAD: 100 }

/**
 * Quarter turns in x, when x is a whole number of them. In radians a large x is never
 * recognisably a multiple of π/2, since neighbouring doubles are too far apart.
 */
function quarterTurns(x: number, quarter: number): number | null {
  const q = x / quarter
  const n = Math.round(q)
  const noise = 4e-16 * Math.max(1, Math.abs(q))
  // Around 0 there is nothing to repair: sin of a tiny number is that number, not 0.
  return noise < 1e-9 && (n ? Math.abs(q - n) < noise : x === 0) ? ((n % 4) + 4) % 4 : null
}
/** Whole turns are dropped while they are still exact, so sin(3600000000030°) keeps all its digits. */
const reduced = (x: number, quarter: number, unit: number): number => (unit === 1 ? x : (x % (4 * quarter)) * unit)

const sine = (x: number, quarter: number, unit: number): number => {
  const n = quarterTurns(x, quarter)
  return n === null ? Math.sin(reduced(x, quarter, unit)) : n === 1 ? 1 : n === 3 ? -1 : 0
}
const cosine = (x: number, quarter: number, unit: number): number => {
  const n = quarterTurns(x, quarter)
  return n === null ? Math.cos(reduced(x, quarter, unit)) : n === 0 ? 1 : n === 2 ? -1 : 0
}
/** sin with exact zeros and units at quarter turns, so sin(180°) is 0 rather than 1.2e-16. */
export const sinIn = (x: number, mode: AngleMode): number => sine(x, QUARTER[mode], toRad[mode])
export const cosIn = (x: number, mode: AngleMode): number => cosine(x, QUARTER[mode], toRad[mode])

/**
 * A trig or inverse trig function in one angle unit; NaN means "undefined here", which the
 * diagnosing evaluator turns into a message. The name and unit are looked up once, not per
 * point, which also keeps hot loops simple. (With the lookup in the loop, tan(x) was seen to turn
 * into NaN halfway through a search in some runs; a fault in optimised code is suspected, not shown.)
 */
export function trigFn(fn: string, mode: AngleMode): Fn1 {
  const [quarter, unit] = [QUARTER[mode], toRad[mode]]
  const over = (a: number, b: number) => (b === 0 ? NaN : a / b)
  const sin: Fn1 = (x) => sine(x, quarter, unit)
  const cos: Fn1 = (x) => cosine(x, quarter, unit)
  switch (fn) {
    case 'sin': return sin
    case 'cos': return cos
    case 'tan': return (x) => over(sin(x), cos(x))
    case 'cot': return (x) => over(cos(x), sin(x))
    case 'sec': return (x) => over(1, cos(x))
    case 'csc': return (x) => over(1, sin(x))
    case 'arcsin': return (x) => Math.asin(x) / unit
    case 'arccos': return (x) => Math.acos(x) / unit
    case 'arctan': return (x) => Math.atan(x) / unit
    case 'arccot': return (x) => (Math.PI / 2 - Math.atan(x)) / unit
    case 'arcsec': return (x) => Math.acos(1 / x) / unit
    case 'arccsc': return (x) => Math.asin(1 / x) / unit
    default: return () => NaN
  }
}
export const trigNum = (fn: string, x: number, mode: AngleMode): number => trigFn(fn, mode)(x)

export function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0) return NaN
  if (n > 170) return Infinity
  let r = 1
  for (let i = 2; i <= n; i++) r *= i
  return r
}

export function nCr(n: number, k: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(k) || n < 0 || k < 0) return NaN
  if (k > n) return 0
  const m = Math.min(k, n - k)
  let r = 1
  for (let i = 1; i <= m && r !== Infinity; i++) {
    const f = n - m + i
    // Cancel before multiplying: every step stays an exact integer for as long as one fits.
    const g = r < 2 ** 53 ? gcd(r, i) : 0
    r = g ? (r / g) * (f / (i / g)) : r * (f / i)
  }
  return r
}
export function nPr(n: number, k: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(k) || n < 0 || k < 0) return NaN
  let r = 1
  for (let i = 0; i < k && r !== 0 && r !== Infinity; i++) r *= n - i
  return r
}

/** Remainder with the sign of b. A remainder that is only rounding noise, as in 0.3 mod 0.1, is 0. */
export function mod(a: number, b: number): number {
  if (b === 0 || !Number.isFinite(b)) return NaN
  const r = a % b
  const m = r !== 0 && r < 0 !== b < 0 ? r + b : r
  const noise = Math.min(1e-9 * Math.abs(b), 4e-16 * Math.abs(a))
  return Math.abs(r) <= noise || Math.abs(r) >= Math.abs(b) - noise ? 0 : m
}
/** Rounds half away from zero, on the decimal digits as written: 1.005 to two places is 1.01. */
export function roundTo(x: number, places = 0): number {
  if (!Number.isFinite(x)) return x
  if (!Number.isInteger(places) || Math.abs(places) > 300) return NaN
  const shift = (y: number, by: number) => { const [m, e] = String(y).split('e'); return Number(`${m}e${Number(e ?? 0) + by}`) }
  const y = shift(Math.round(shift(Math.abs(x), places)), -places)
  return x < 0 && y !== 0 ? -y : y
}
export const gcd = (a: number, b: number): number => {
  if (!Number.isInteger(a) || !Number.isInteger(b)) return NaN
  let [x, y] = [Math.abs(a), Math.abs(b)]
  while (y) [x, y] = [y, x % y]
  return x
}
export const lcm = (a: number, b: number): number => (a && b ? Math.abs((a / gcd(a, b)) * b) : 0)

/** Real power that keeps odd roots of negatives, given the exponent's reduced denominator when known. */
export function powReal(a: number, b: number, oddRoot = false): number {
  if (a < 0 && !Number.isInteger(b) && oddRoot) {
    const mag = Math.abs(a) ** b
    // Odd denominator: the sign depends on whether the numerator is odd.
    for (let d = 3; d < 65; d += 2) {
      const n = b * d
      if (Math.abs(n - Math.round(n)) < 1e-12 * Math.max(1, Math.abs(n))) return Math.round(n) % 2 ? -mag : mag
    }
  }
  // JavaScript makes NaN⁰ = 1, which would give (ln x)⁰ a value where ln x has none.
  return Number.isNaN(a) ? NaN : a ** b
}

export const realRoot = (x: number, n: number): number => {
  if (n === 0) return NaN
  if (x < 0) return Number.isInteger(n) && Math.abs(n % 2) === 1 ? -realRoot(-x, n) : NaN
  const r = x ** (1 / n)
  const k = Math.round(r)
  return k ** n === x ? k : r
}

const GK_X = [0.991455371120813, 0.949107912342759, 0.864864423359769, 0.741531185599394, 0.586087235467691, 0.405845151377397, 0.207784955007898, 0]
const GK_K = [0.022935322010529, 0.063092092629979, 0.104790010322250, 0.140653259715525, 0.169004726639267, 0.190350578064785, 0.204432940075298, 0.209482141084728]
const GK_G = [0, 0.129484966168870, 0, 0.279705391489277, 0, 0.381830050505119, 0, 0.417959183673469]

/**
 * A second look at the same samples: weights that give 0 for every polynomial up to degree 12, with opposite signs
 * left and right. Two jumps placed evenly around the middle cancel in Kronrod − Gauss, but not here.
 */
const LOPSIDED = GK_X.slice(0, 7).map((x, i, xs) => xs.reduce((p, y, j) => (j === i ? p : p / (x * x - y * y)), 1 / x)).map((w, _, ws) => w / ws.reduce((s, t) => s + Math.abs(t), 0))

/** [integral, error estimate, integral of |f|, f at the two outermost samples: left, right, left, right] */
function gk15(f: Fn1, a: number, b: number): [number, number, number, number[]] {
  const c = (a + b) / 2
  const h = (b - a) / 2
  const at = (x: number): number => {
    const y = f(x)
    if (!Number.isNaN(y)) return y
    // A single missing point, such as sin(x)/x at 0, does not change the area.
    const [l, r] = [f(x - h * 1e-6), f(x + h * 1e-6)]
    return Math.abs(l - r) <= 1e-3 * (1 + Math.abs(l)) ? (l + r) / 2 : NaN
  }
  let k = 0
  let g = 0
  let size = 0
  let jumps = 0
  const ends: number[] = []
  for (let i = 0; i < 8; i++) {
    const p = i === 7 ? 0 : at(c - h * GK_X[i])
    const q = at(c + h * GK_X[i])
    k += GK_K[i] * (p + q)
    g += GK_G[i] * (p + q)
    size += GK_K[i] * (Math.abs(p) + Math.abs(q))
    if (i < 7) jumps += LOPSIDED[i] * (q - p)
    if (i < 2) ends.push(p, q)
  }
  return [k * h, Math.max(Math.abs(k - g), Math.abs(jumps) > 1e-6 * size ? Math.abs(jumps) : 0) * h, size * h, ends]
}

/** Integral over a ray [a, ∞) or (−∞, a], summed over blocks that double in length. */
function tail(f: Fn1, a: number, dir: 1 | -1, nested: boolean): { v: number; size: number } {
  const g: Fn1 = (t) => f(a + dir * t)
  const bad = { v: NaN, size: NaN }
  let [v, size] = [0, 0]
  const blocks: number[] = []
  let [oneSign, last] = [true, 1]
  const fade = () => { const [x, y, z] = blocks.slice(-3); return { z, ratio: z / y, steady: Math.abs(z / y - y / x) <= 1e-3 } }
  for (let k = 0; k < 48; k++) {
    const [from, to] = [k ? 2 ** (k - 1) : 0, 2 ** k]
    const p = piece(g, from, to, nested ? 4 : k > 3 ? 32 : 4, nested ? 1e-9 : 1e-11)
    if (Number.isNaN(p.v)) {
      // e⁻ˣ²·eˣ has long been 0 where eˣ grows out of range.
      if (k > 3 && blocks[k - 1] <= 1e-17 * size) return { v, size }
      // Waves too fine to follow. When their size fades fast enough, the area exists all the same.
      return Number.isFinite(p.size) && k > 3 && p.size < 0.75 * blocks[k - 1] ? squeezed(g) : bad
    }
    v += p.v
    size += p.size
    blocks.push(p.size)
    // Six doublings without shrinking: x, 1/x or a wave that never dies down.
    if (k >= 12 && blocks.slice(-6).every((b, i, w) => b > 0 && (i === 0 || b >= 0.99 * w[i - 1]))) return bad
    oneSign = Math.abs(p.v) >= p.size * (1 - 1e-9)
    last = Math.sign(p.v)
    // Past 4096 nothing new is expected once three blocks in a row are negligible.
    if (k >= (nested ? 6 : 12) && blocks.slice(-3).every((b) => b <= 1e-17 * size)) return { v, size }
  }
  // Powers of x fall by a fixed ratio per block; a ratio near 1 (as for 1/x) means the area never settles.
  const { z, ratio, steady } = fade()
  if (ratio < 0.75 && z <= 1e-12 * size) return { v, size }
  if (!(ratio < 0.95) || !steady || !oneSign) return bad
  return { v: v + (last * z * ratio) / (1 - ratio), size }
}

/** Integral over [0, ∞) by t/(1 − t²), which maps [0, 1) onto it; good to about six digits for fine waves. */
function squeezed(g: Fn1): { v: number; size: number } {
  const p = piece((t) => {
    const d = 1 - t * t
    const y = g(t / d) * ((1 + t * t) / (d * d))
    return Number.isNaN(y) && t > 0.999 ? 0 : y
  }, 0, 1, 4, 1e-11)
  return p.e <= 1e-6 * Math.max(1, p.size) ? { v: p.sum, size: p.size } : { v: NaN, size: NaN }
}

/** A jump, as of floor(x), between the outermost sample of [a, b] and its end, where gk15 cannot see it. */
function hiddenJump(f: Fn1, { a, b, ends }: Part): number | null {
  const [c, h] = [(a + b) / 2, (b - a) / 2]
  for (const [i, d] of [-h, h].entries()) {
    let [p, q] = [c + d * GK_X[0], c + d * (1 - 1e-12)]
    const [y, tip] = [ends[i], f(q)]
    if (!(Math.abs(tip - y) > 2 * Math.abs(y - ends[i + 2]) + 1e-9 * Math.abs(y))) continue
    for (let k = 0; k < 60; k++) { const m = (p + q) / 2; if (m === p || m === q) break; if (Math.abs(f(m) - y) < Math.abs(f(m) - tip)) p = m; else q = m }
    if (Math.abs(f(q) - f(p)) >= 0.5 * Math.abs(tip - y)) return q
  }
  return null
}

interface Part { a: number; b: number; v: number; e: number; s: number; ends: number[]; /** Errors of the parts this one was cut from. */ past: number[] }

function piece(f: Fn1, a: number, b: number, panels: number, tol: number): { v: number; size: number; /** The best estimate and its error, even when v was refused. */ sum: number; e: number } {
  const bad = { v: NaN, size: NaN, sum: NaN, e: NaN }
  const parts: Part[] = []
  // Running totals steer the loop; the answer is added up afresh at the end.
  let [error, all] = [0, 0]
  const push = (p: number, q: number, past: number[]) => {
    const [v, e, s, ends] = gk15(f, p, q)
    parts.push({ a: p, b: q, v, e, s, ends, past })
    error += e
    all += s
  }
  for (let i = 0; i < panels; i++) push(a + ((b - a) * i) / panels, a + ((b - a) * (i + 1)) / panels, [])
  const total = (k: 'v' | 'e' | 's') => parts.reduce((s, p) => s + p[k], 0)
  // Any narrower and the outer sample points would round onto the ends, where 1/∛x does not exist.
  const splits = (p: Part) => p.b - p.a > 4e-13 * Math.max(Math.abs(p.a), Math.abs(p.b))
  for (let iter = 0; iter < 1200; iter++) {
    if (!Number.isFinite(all)) return bad
    // Corners settle quickly; past that point extra halving only chases rounding errors.
    if (error <= (iter < 400 ? tol : Math.max(tol, 1e-11)) * all) break
    let worst = 0
    for (let i = 1; i < parts.length; i++) if (parts[i].e > parts[worst].e) worst = i
    const p = parts[worst]
    if (!splits(p)) break
    // Twenty halvings shrink the error of any area that exists; that of 1/x stays as it was.
    if (p.past.length >= 30 && p.e >= 0.2 * p.past[p.past.length - 20]) break
    const m = (p.a + p.b) / 2
    const past = [...p.past, p.e]
    parts.splice(worst, 1)
    error -= p.e
    all -= p.s
    push(p.a, m, past)
    push(m, p.b, past)
  }
  for (const p of [...parts]) {
    const at = hiddenJump(f, p)
    if (at === null || !splits(p)) continue
    parts.splice(parts.indexOf(p), 1)
    push(p.a, at, [])
    push(at, p.b, [])
  }
  const size = total('s')
  const [sum, e] = [total('v'), total('e')]
  return { v: e <= 1e-6 * size ? sum : NaN, size, sum, e }
}

/** Adaptive Gauss–Kronrod. Returns NaN when the integrand is undefined or the error will not settle. */
export function integrate(f: Fn1, a: number, b: number, tol = 1e-11, nested = false): number {
  if (a === b) return Number.isFinite(a) ? 0 : NaN
  if (a > b) return -integrate(f, b, a, tol, nested)
  if (Number.isNaN(a) || Number.isNaN(b)) return NaN
  let sum: { v: number; size: number }[]
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    const from = Number.isFinite(a) ? a : Number.isFinite(b) ? b : 0
    sum = [...(b === Infinity ? [tail(f, from, 1, nested)] : []), ...(a === -Infinity ? [tail(f, from, -1, nested)] : [])]
  } else if (b - a <= 64) {
    sum = [piece(f, a, b, b - a <= 8 || tol > 1e-12 ? 4 : 16, tol)]
  } else {
    // A wide range can hide a narrow peak between sample points, so look closely around the origin.
    const cuts = [a, b, 0]
    for (let r = 16; r < Math.max(-a, b); r *= 2) cuts.push(r, -r)
    const at = [...new Set(cuts)].filter((c) => c >= a && c <= b).sort((p, q) => p - q)
    sum = at.slice(1).map((c, i) => piece(f, at[i], c, nested ? 32 : Math.min(1024, Math.max(32, Math.ceil(c - at[i]))), tol))
  }
  const v = sum.reduce((s, p) => s + p.v, 0)
  // Areas that cancel leave rounding dust behind.
  return Math.abs(v) <= (nested ? tol : 1e-14) * sum.reduce((s, p) => s + p.size, 0) ? 0 : v
}

/** For searches: a coarse start, and one substitution for a whole ray. */
export function integrateQuick(f: Fn1, a: number, b: number, tol: number): number {
  if (a === b) return Number.isFinite(a) ? 0 : NaN
  if (a > b) return -integrateQuick(f, b, a, tol)
  if (Number.isNaN(a) || Number.isNaN(b)) return NaN
  if (Number.isFinite(a) && Number.isFinite(b)) return piece(f, a, b, 4, tol).v
  const from = Number.isFinite(a) ? a : Number.isFinite(b) ? b : 0
  return (b === Infinity ? squeezed((t) => f(from + t)).v : 0) + (a === -Infinity ? squeezed((t) => f(from - t)).v : 0)
}

/** Central difference with one Richardson step; about 10 significant digits on smooth functions. */
export function derivative(f: Fn1, x: number): number {
  const h = 1e-3 * Math.max(1, Math.abs(x))
  const d = (s: number) => (f(x + s) - f(x - s)) / (2 * s)
  const [d1, d2, d3] = [d(h), d(h / 2), d(h / 4)]
  const r1 = (4 * d2 - d1) / 3
  const r2 = (4 * d3 - d2) / 3
  return (16 * r2 - r1) / 15
}

/** Value at t = 0 of the polynomial through (t, y), (t/2, …), (t/4, …), …, built by Neville's scheme. */
function extrapolate(ys: number[]): number {
  const p = [...ys]
  for (let k = 1; k < p.length; k++) for (let i = 0; i < p.length - k; i++) p[i] = p[i + 1] + (p[i + 1] - p[i]) / (2 ** k - 1)
  return p[0]
}
/** Aitken's step, exact for L + c·rᵏ; it settles roots such as √x, which no polynomial can follow. */
function aitken([a, b, c]: number[]): number {
  const [d1, d2] = [b - a, c - b]
  if (d2 === 0) return c
  return Math.abs(d2) < 0.98 * Math.abs(d1) ? c - (d2 * d2) / (d2 - d1) : NaN
}

/**
 * Limit of y(t) as t → 0⁺ from samples at t, t/2, t/4, … NaN when there is none,
 * null when y is not defined close to 0.
 */
function sideLimit(y: Fn1, t0: number, steps = 27): number | null {
  const ys = Array.from({ length: steps }, (_, k) => y(t0 * 2 ** -k))
  // Differences too small to represent end in a run of exact zeros; those say nothing about the limit.
  let z = ys.length
  while (z > 0 && ys[z - 1] === 0) z--
  if (z > 3 && z < ys.length) {
    const before = ys.slice(z - 4, z)
    if (Math.abs(before[3]) > 1e-6 * Math.max(...ys.filter(Number.isFinite).map(Math.abs)) && new Set(before).size === 4) ys.fill(NaN, z)
  }
  const seen = (k: number) => Math.min(1, Math.max(...ys.slice(0, k).filter(Number.isFinite).map(Math.abs)))
  let best: { v: number; e: number; scale: number } | null = null
  for (const [width, guess] of [[5, extrapolate], [3, aitken]] as const) {
    for (let k = 0; k + width < ys.length; k++) {
      const w = ys.slice(k, k + width + 1)
      if (!w.every(Number.isFinite)) continue
      const [p, q] = [guess(w.slice(0, width)), guess(w.slice(1))]
      const scale = Math.max(Math.abs(q), Math.max(...w) - Math.min(...w), seen(k + width + 1))
      const e = Math.abs(p - q)
      if (!(e <= 1e-6 * scale)) continue
      // While x and its decimals double together, floor(x)/x seems to head elsewhere. A true limit is approached
      // at the same rate at points that are no simple multiple of x.
      const [last, prev] = [w[width] - q, w[width - 1] - q]
      const rate = last && prev ? Math.max(0, -Math.log2(Math.abs(last / prev))) : 0
      const slack = 0.05 * Math.max(Math.abs(last), Math.abs(prev)) + e + 1e-7 * scale
      if ([2 + Math.sqrt(3), 3 + Math.SQRT2, 7 + Math.sqrt(5)].some((d) => Math.abs(y((t0 * 2 ** -(k + width)) / d) - q - last * d ** -rate) > slack)) continue
      // Rounding errors grow on the way: a later guess does not overrule an earlier good one.
      if (best && best.e <= 1e-7 * best.scale && Math.abs(q - best.v) > 1000 * best.e) continue
      if (!best || e / (scale || 1) < best.e / (best.scale || 1)) best = { v: q, e, scale }
      if (e <= 1e-10 * scale) break
    }
    if (best && best.e <= 1e-10 * best.scale) break
  }
  if (best) {
    const sharp = best.e <= 1e-10 * best.scale
    if (Math.abs(best.v) <= (sharp ? 1e-11 : 1e-6) * best.scale) return 0
    return snap(best.v, sharp ? 1e-9 : 1e-7)
  }
  // x² + x³/|x| left of 0 is nothing but rounding errors.
  if (ys.every((v) => Math.abs(v) <= 1e-12)) return 0
  // Growing without bound: each doubling adds at least as much as the one before, as ln does.
  const real = ys.filter((v) => !Number.isNaN(v))
  const end = real.slice(-8)
  const sign = Math.sign(end[end.length - 1] ?? 0)
  const grows = end.length > 5 && end.every((v, i) => {
    if (v === sign * Infinity) return true
    if (i === 0) return true
    const step = (v - end[i - 1]) * sign
    return v * sign > 0 && step > 0 && (i < 2 || step >= 0.98 * (end[i - 1] - end[i - 2]) * sign)
  })
  // Rounding errors of x² − x² may grow too, but only as long as x keeps doubling.
  if (grows) return [3 + Math.SQRT2, 5 + Math.sqrt(5), 9 + Math.sqrt(7)].every((k) => { const v = y((t0 * 2 ** (1 - steps)) / k) * sign; return Number.isNaN(v) || v >= end[end.length - 1] * sign }) ? sign * Infinity : NaN
  return ys.slice(-10).every(Number.isNaN) && real.length < 6 ? null : NaN
}

/** Two-sided limit, or the one-sided one where f exists on a single side only. `unit` widens the first step. */
export function limit(f: Fn1, a: number, unit = 1, steps?: number): number {
  if (Number.isNaN(a)) return NaN
  if (!Number.isFinite(a)) {
    const v = sideLimit((t) => f(Math.sign(a) / t), 0.0473) ?? NaN
    // x³ − x² · x is nothing but rounding errors.
    if (Number.isNaN(v) && [21.3, 42.7, 85.1, 170.9].every((x) => Math.abs(f(Math.sign(a) * x)) <= 4e-16 * x ** 3)) return 0
    return snap(v, 1e-7)
  }
  const t0 = 0.0473 * unit * Math.max(1, Math.abs(a))
  const [l, r] = [sideLimit((t) => f(a - t), t0, steps), sideLimit((t) => f(a + t), t0, steps)]
  if (l === null || r === null) return l ?? r ?? NaN
  if (l === r) return l
  if (!Number.isFinite(l) || !Number.isFinite(r)) return NaN
  if (!(Math.abs(l - r) <= 1e-6 * Math.max(1e-3, Math.abs(l), Math.abs(r)))) return NaN
  return snap((l + r) / 2, 1e-9)
}

/** Derivative at one point, or NaN where there is none: at a corner, a jump, a vertical tangent or outside the domain. */
export function derivativeAt(f: Fn1, x: number): number {
  const y = f(x)
  if (!Number.isFinite(y)) return NaN
  const quotient = (t: number) => (f(t) - y) / (t - x)
  const slope = limit(quotient, x, 1, 16)
  const mid = derivative(f, x)
  if (Number.isFinite(slope)) return snap(Math.abs(mid - slope) <= 1e-6 * Math.max(1, Math.abs(slope)) ? mid : slope, 1e-11)
  if (!Number.isNaN(slope)) return NaN
  // Too noisy for a limit: accept the central difference if the two sides close in on each other.
  const gap = (h: number) => Math.abs(quotient(x + h) - quotient(x - h))
  const h = 1e-2 * Math.max(1, Math.abs(x))
  return gap(h / 4) <= 0.5 * gap(h) && gap(h / 4) <= 1e-2 * Math.max(1, Math.abs(mid)) ? mid : NaN
}

/** Pulls numerically computed values such as 0.99999999998 onto the round number they approximate. */
export function snap(x: number, tol = 1e-7): number {
  for (const d of [1, 2, 3, 4, 5, 6, 8, 10]) {
    const n = Math.round(x * d) / d
    if (Math.abs(x - n) < tol * Math.max(1, Math.abs(x))) return n
  }
  return x
}

/** Bisection/secant hybrid on a bracketing interval. */
export function refineRoot(f: Fn1, a: number, b: number): number {
  let [fa, fb] = [f(a), f(b)]
  if (fa === 0) return a
  if (fb === 0) return b
  for (let i = 0; i < 80; i++) {
    let m = (a + b) / 2
    if (i % 3 !== 2) {
      const s = b - (fb * (b - a)) / (fb - fa)
      if (s > Math.min(a, b) && s < Math.max(a, b)) m = s
    }
    const fm = f(m)
    if (fm === 0 || Math.abs(b - a) < 1e-15 * Math.max(1, Math.abs(m))) return m
    if (fm * fa < 0) { b = m; fb = fm } else { a = m; fa = fm }
  }
  return (a + b) / 2
}

/** All sign-changing and touching roots of f on [a, b], ignoring poles. */
export function findRoots(f: Fn1, a: number, b: number, samples = 800): number[] {
  const out: number[] = []
  const scale = (b - a) / samples
  const add = (x: number) => {
    const s = Math.abs(f(Math.round(x * 1e6) / 1e6)) <= Math.abs(f(x)) ? Math.round(x * 1e6) / 1e6 : x
    if (!out.some((o) => Math.abs(o - s) < scale * 0.02 + 1e-9)) out.push(s)
  }
  const xs = Array.from({ length: samples + 1 }, (_, i) => a + i * scale)
  const ys = xs.map(f)
  for (let i = 0; i <= samples; i++) {
    if (ys[i] === 0) { add(xs[i]); continue }
    if (i && ys[i] * ys[i - 1] < 0) {
      const r = refineRoot(f, xs[i - 1], xs[i])
      // A pole also changes sign, but |f| blows up there instead of vanishing.
      if (Math.abs(f(r)) <= Math.min(Math.abs(ys[i]), Math.abs(ys[i - 1])) + 1e-9) add(r)
    } else if (i > 1 && ys[i - 1] !== 0 && ys[i - 2] !== 0 && (ys[i - 1] !== ys[i] || ys[i - 1] !== ys[i - 2]) && Math.abs(ys[i - 1]) <= Math.abs(ys[i]) && Math.abs(ys[i - 1]) <= Math.abs(ys[i - 2])) {
      const m = minimize((x) => Math.abs(f(x)), xs[i - 2], xs[i])
      const size = Math.max(Math.abs(ys[i]), Math.abs(ys[i - 2]))
      if (Math.abs(f(m)) < 1e-10 * Math.max(1, size)) add(m)
    }
  }
  return out.sort((p, q) => p - q)
}

/** Golden-section search. */
export function minimize(f: Fn1, a: number, b: number): number {
  const g = (Math.sqrt(5) - 1) / 2
  let [c, d] = [b - g * (b - a), a + g * (b - a)]
  let [fc, fd] = [f(c), f(d)]
  for (let i = 0; i < 90 && Math.abs(b - a) > 1e-13 * Math.max(1, Math.abs(a)); i++) {
    if (fc < fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c) } else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d) }
  }
  return (a + b) / 2
}

// ----------------------------------------------------------------- statistics

export const normalPdf = (x: number, mu = 0, sigma = 1): number =>
  sigma > 0 ? Math.exp(-0.5 * ((x - mu) / sigma) ** 2) / (sigma * Math.sqrt(2 * Math.PI)) : NaN

/** P(Z ≤ z): power series near the centre, continued fraction in the tails. */
export function phi(z: number): number {
  if (z === Infinity) return 1
  if (z === -Infinity) return 0
  const a = Math.abs(z)
  let upper: number
  if (a < 3) {
    let term = a
    let sum = a
    for (let k = 1; k < 200 && Math.abs(term) > 1e-17 * sum; k++) { term *= (a * a) / (2 * k + 1); sum += term }
    upper = 0.5 - sum * normalPdf(a)
  } else {
    let cf = 0
    for (let k = 60; k > 0; k--) cf = k / (a + cf)
    upper = normalPdf(a) / (a + cf)
  }
  return z > 0 ? 1 - upper : upper
}
export const normalCdf = (lo: number, hi: number, mu = 0, sigma = 1): number =>
  !(sigma > 0) ? NaN
    // Above the mean, 1 − tiny loses every digit of the tail; mirror it instead.
    : lo > mu && hi > mu ? phi((mu - lo) / sigma) - phi((mu - hi) / sigma) : phi((hi - mu) / sigma) - phi((lo - mu) / sigma)

export function inverseNormal(p: number): number {
  if (p <= 0 || p >= 1) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN
  return refineRoot((z) => phi(z) - p, -39, 39)
}

export function binomPdf(n: number, p: number, k: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(k) || n < 0 || p < 0 || p > 1) return NaN
  if (k < 0 || k > n) return 0
  if (p === 0) return k === 0 ? 1 : 0
  if (p === 1) return k === n ? 1 : 0
  if (n < 500) return nCr(n, k) * p ** k * (1 - p) ** (n - k)
  // Loader's saddle-point form stays accurate where factorials would overflow or lose digits.
  if (k === 0 || k === n) return Math.exp(n * (k ? Math.log(p) : Math.log1p(-p)))
  const err = (m: number) => (m < 16 ? Math.log(factorial(m)) - (m + 0.5) * Math.log(m) + m - 0.5 * Math.log(2 * Math.PI) : (1 / 12 - (1 / 360 - (1 / 1260 - 1 / 1680 / (m * m)) / (m * m)) / (m * m)) / m)
  const deviance = (x: number, m: number) => {
    const u = (x - m) / (x + m)
    if (Math.abs(u) >= 0.1) return x * Math.log(x / m) + m - x
    let [s, term] = [(x - m) * u, 2 * x * u]
    for (let j = 1; j < 60; j++) { term *= u * u; const next = s + term / (2 * j + 1); if (next === s) break; s = next }
    return s
  }
  return Math.exp(err(n) - err(k) - err(n - k) - deviance(k, n * p) - deviance(n - k, n * (1 - p))) * Math.sqrt(n / (2 * Math.PI * k * (n - k)))
}
export function binomCdf(n: number, p: number, k: number): number {
  const top = Math.floor(k)
  if (Number.isNaN(binomPdf(n, p, 0)) || Number.isNaN(top)) return NaN
  if (top < 0 || (p === 1 && top < n)) return 0
  if (top >= n || p === 0) return 1
  // Add up whichever tail is shorter, walking away from the peak until the terms vanish.
  const low = top <= n * p
  let i = low ? top : top + 1
  let term = binomPdf(n, p, i)
  let s = term
  const odds = p / (1 - p)
  for (let c = 0; c < 5_000_000; c++) {
    term *= low ? i / ((n - i + 1) * odds) : ((n - i) * odds) / (i + 1)
    i += low ? -1 : 1
    if (i < 0 || i > n || term <= 1e-18 * s) break
    s += term
  }
  return Math.min(1, low ? s : 1 - s)
}
