import type { AngleMode } from './exact'

export type Fn1 = (x: number) => number

export const toRad: Record<AngleMode, number> = { DEG: Math.PI / 180, RAD: 1, GRAD: Math.PI / 200 }
const QUARTER: Record<AngleMode, number> = { DEG: 90, RAD: Math.PI / 2, GRAD: 100 }

/** sin with exact zeros and units at quarter turns, so sin(180°) is 0 rather than 1.2e-16. */
export function sinIn(x: number, mode: AngleMode): number {
  const q = x / QUARTER[mode]
  const n = Math.round(q)
  if (Math.abs(q - n) < 4e-16 * Math.max(1, Math.abs(q))) return [0, 1, 0, -1][((n % 4) + 4) % 4]
  return Math.sin(x * toRad[mode])
}
export const cosIn = (x: number, mode: AngleMode): number => {
  const q = x / QUARTER[mode]
  const n = Math.round(q)
  if (Math.abs(q - n) < 4e-16 * Math.max(1, Math.abs(q))) return [1, 0, -1, 0][((n % 4) + 4) % 4]
  return Math.cos(x * toRad[mode])
}

/** NaN means "undefined here"; the diagnosing evaluator turns that into a message. */
export function trigNum(fn: string, x: number, mode: AngleMode): number {
  const over = (a: number, b: number) => (b === 0 ? NaN : a / b)
  switch (fn) {
    case 'sin': return sinIn(x, mode)
    case 'cos': return cosIn(x, mode)
    case 'tan': return over(sinIn(x, mode), cosIn(x, mode))
    case 'cot': return over(cosIn(x, mode), sinIn(x, mode))
    case 'sec': return over(1, cosIn(x, mode))
    case 'csc': return over(1, sinIn(x, mode))
    case 'arcsin': return Math.asin(x) / toRad[mode]
    case 'arccos': return Math.acos(x) / toRad[mode]
    case 'arctan': return Math.atan(x) / toRad[mode]
    case 'arccot': return (Math.PI / 2 - Math.atan(x)) / toRad[mode]
    case 'arcsec': return Math.acos(1 / x) / toRad[mode]
    case 'arccsc': return Math.asin(1 / x) / toRad[mode]
    default: return NaN
  }
}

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
  for (let i = 1; i <= m; i++) r = (r * (n - m + i)) / i
  return r < 2 ** 53 ? Math.round(r) : r
}
export function nPr(n: number, k: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(k) || n < 0 || k < 0) return NaN
  let r = 1
  for (let i = 0; i < k; i++) r *= n - i
  return r
}

export const mod = (a: number, b: number): number => (b === 0 ? NaN : a - b * Math.floor(a / b))
export const gcd = (a: number, b: number): number => {
  let [x, y] = [Math.abs(a), Math.abs(b)]
  while (y) [x, y] = [y, x % y]
  return x
}
export const lcm = (a: number, b: number): number => (a && b ? Math.abs(a * b) / gcd(a, b) : 0)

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
  return a ** b
}

export const realRoot = (x: number, n: number): number => {
  if (n === 0) return NaN
  if (x < 0) return Number.isInteger(n) && Math.abs(n % 2) === 1 ? -((-x) ** (1 / n)) : NaN
  const r = x ** (1 / n)
  const k = Math.round(r)
  return k ** n === x ? k : r
}

const GK_X = [0.991455371120813, 0.949107912342759, 0.864864423359769, 0.741531185599394, 0.586087235467691, 0.405845151377397, 0.207784955007898, 0]
const GK_K = [0.022935322010529, 0.063092092629979, 0.104790010322250, 0.140653259715525, 0.169004726639267, 0.190350578064785, 0.204432940075298, 0.209482141084728]
const GK_G = [0, 0.129484966168870, 0, 0.279705391489277, 0, 0.381830050505119, 0, 0.417959183673469]

function gk15(f: Fn1, a: number, b: number): [number, number] {
  const c = (a + b) / 2
  const h = (b - a) / 2
  let k = 0
  let g = 0
  for (let i = 0; i < 8; i++) {
    const s = i === 7 ? f(c) : f(c - h * GK_X[i]) + f(c + h * GK_X[i])
    k += GK_K[i] * s
    g += GK_G[i] * s
  }
  return [k * h, Math.abs((k - g) * h)]
}

/** Adaptive Gauss–Kronrod. Returns NaN when the integrand is undefined or the error will not settle. */
export function integrate(f: Fn1, a: number, b: number): number {
  if (a === b) return 0
  if (a > b) return -integrate(f, b, a)
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    // x = t/(1−t²) maps (−1, 1) onto the whole line.
    const g = (t: number) => {
      const d = 1 - t * t
      const y = f(t / d) * ((1 + t * t) / (d * d))
      return Number.isFinite(y) ? y : 0
    }
    const inv = (x: number) => (x === Infinity ? 1 : x === -Infinity ? -1 : x === 0 ? 0 : (Math.sqrt(1 + 4 * x * x) - 1) / (2 * x))
    return integrate(g, inv(a), inv(b))
  }
  const parts: { a: number; b: number; v: number; e: number }[] = []
  for (let i = 0; i < 4; i++) {
    const [p, q] = [a + ((b - a) * i) / 4, a + ((b - a) * (i + 1)) / 4]
    const [v, e] = gk15(f, p, q)
    parts.push({ a: p, b: q, v, e })
  }
  for (let iter = 0; iter < 400; iter++) {
    const total = parts.reduce((s, p) => s + p.v, 0)
    const err = parts.reduce((s, p) => s + p.e, 0)
    if (!Number.isFinite(total)) return NaN
    if (err <= 1e-11 * Math.max(1, Math.abs(total))) return total
    let worst = 0
    for (let i = 1; i < parts.length; i++) if (parts[i].e > parts[worst].e) worst = i
    const p = parts[worst]
    const m = (p.a + p.b) / 2
    if (m === p.a || m === p.b) break
    const [v1, e1] = gk15(f, p.a, m)
    const [v2, e2] = gk15(f, m, p.b)
    parts.splice(worst, 1, { a: p.a, b: m, v: v1, e: e1 }, { a: m, b: p.b, v: v2, e: e2 })
  }
  const total = parts.reduce((s, p) => s + p.v, 0)
  const err = parts.reduce((s, p) => s + p.e, 0)
  return err <= 1e-6 * Math.max(1, Math.abs(total)) ? total : NaN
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

export function limit(f: Fn1, a: number): number {
  if (!Number.isFinite(a)) {
    const s = Math.sign(a)
    const [y1, y2] = [f(s * 1e6), f(s * 1e8)]
    if (Math.abs(y1) > 1e5 && Math.abs(y2) > Math.abs(y1) * 1.5) return Math.sign(y2) * Infinity
    const v = y2 + (y2 - y1) / 99
    return Math.abs(y2 - y1) < 1e-4 * Math.max(1, Math.abs(y2)) ? snap(v) : NaN
  }
  const side = (s: number) => {
    const h = 1e-3 * Math.max(1, Math.abs(a))
    const [y1, y2, y3] = [f(a + s * h), f(a + (s * h) / 2), f(a + (s * h) / 4)]
    if (Math.abs(y3) > 1.8 * Math.abs(y2) && Math.abs(y2) > 1.8 * Math.abs(y1) && Math.abs(y1) > 10) return Math.sign(y3) * Infinity
    return (8 * y3 - 6 * y2 + y1) / 3
  }
  const [l, r] = [side(-1), side(1)]
  if (l === r) return l
  if (Math.abs(l - r) > 1e-5 * Math.max(1, Math.abs(l))) return NaN
  return snap((l + r) / 2)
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
    } else if (i > 1 && ys[i - 1] !== 0 && ys[i - 2] !== 0 && Math.abs(ys[i - 1]) <= Math.abs(ys[i]) && Math.abs(ys[i - 1]) <= Math.abs(ys[i - 2])) {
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
  sigma > 0 ? phi((hi - mu) / sigma) - phi((lo - mu) / sigma) : NaN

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
  let s = k * Math.log(p) + (n - k) * Math.log(1 - p)
  for (let i = 1; i <= k; i++) s += Math.log((n - k + i) / i)
  return Math.exp(s)
}
export function binomCdf(n: number, p: number, k: number): number {
  let s = 0
  for (let i = 0; i <= Math.min(n, Math.floor(k)); i++) s += binomPdf(n, p, i)
  return Math.min(1, s)
}
