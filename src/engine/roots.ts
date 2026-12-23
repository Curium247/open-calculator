import type { Exact } from './exact'
import * as X from './exact'
import { minimize, refineRoot, snap, type Fn1 } from './numeric'

// ---------------------------------------------------------------- polynomials

const at = (c: readonly number[], x: number): number => c.reduceRight((s, k) => s * x + k, 0)
const slope = (c: readonly number[]): number[] => c.slice(1).map((k, i) => k * (i + 1))
/** How large the terms are at x; anything far below this is rounding noise. */
const size = (c: readonly number[], x: number): number => c.reduceRight((s, k) => s * Math.abs(x) + Math.abs(k), 0)

/**
 * Every real root, lowest coefficient first. Between two neighbouring turning points a polynomial
 * crosses zero at most once, so none can slip through however close together they are.
 * `tol` decides when a turning point counts as touching zero.
 */
export function polynomialRoots(coefs: readonly number[], tol = 1e-14): number[] {
  const c = [...coefs]
  while (c.length > 1 && c[c.length - 1] === 0) c.pop()
  if (c.length < 2) return []
  if (c.length === 2) return [-c[0] / c[1]]
  const top = c[c.length - 1]
  const bound = 1 + Math.max(...c.slice(0, -1).map((k) => Math.abs(k / top)))
  const turns = polynomialRoots(slope(c), tol).filter((x) => Math.abs(x) < bound)
  const touches = (x: number) => Math.abs(at(c, x)) <= tol * size(c, x)
  const out: number[] = []
  const marks = [-bound, ...turns, bound]
  for (let i = 0; i < marks.length; i++) {
    const x = marks[i]
    if (i > 0 && i < marks.length - 1 && touches(x)) { out.push(x); continue }
    const y = marks[i + 1]
    if (y === undefined || (i > 0 && touches(x)) || (i + 1 < marks.length - 1 && touches(y))) continue
    if (at(c, x) * at(c, y) < 0) out.push(bisect((t) => at(c, t), x, y))
  }
  return out.filter((x, i) => i === 0 || x !== out[i - 1])
}

/** Narrows a sign change down to neighbouring doubles. */
function bisect(f: Fn1, a: number, b: number): number {
  const up = f(a) < 0
  let [lo, hi] = [a, b]
  for (let i = 0; i < 1100; i++) {
    const m = lo + (hi - lo) / 2
    if (m === lo || m === hi) break
    const y = f(m)
    if (y === 0) return m
    if (y < 0 === up) lo = m
    else hi = m
  }
  return Math.abs(f(lo)) <= Math.abs(f(hi)) ? lo : hi
}

const trimExact = (p: Exact[]): Exact[] => { let n = p.length; while (n > 0 && X.isZero(p[n - 1])) n--; return p.slice(0, n) }
/** Quotient and remainder of exact polynomials; null when the numbers outgrow exact arithmetic. */
function divide(a: Exact[], b: Exact[]): { q: Exact[]; r: Exact[] } | null {
  let r = trimExact(a)
  const q: Exact[] = Array.from({ length: Math.max(0, r.length - b.length + 1) }, () => X.ZERO)
  while (r.length >= b.length) {
    const k = X.div(r[r.length - 1], b[b.length - 1])
    if (!k) return null
    const shift = r.length - b.length
    q[shift] = k
    const next: Exact[] = []
    for (let i = 0; i < r.length - 1; i++) {
      const m = i >= shift ? X.mul(k, b[i - shift]) : X.ZERO
      const d = m && X.sub(r[i], m)
      if (!d) return null
      next.push(d)
    }
    r = trimExact(next)
  }
  return { q, r }
}

/** Divides out repeated factors, so (x − 1/3)⁴ is solved as x − 1/3 and keeps all its digits. */
export function squareFree(p: Exact[]): Exact[] | null {
  if (!p.every((c) => X.asFraction(c))) return null
  let a: Exact[] = trimExact(p)
  const deriv: Exact[] = []
  for (let i = 1; i < a.length; i++) { const d = X.mul(a[i], X.rational(i)); if (!d) return null; deriv.push(d) }
  const whole = a
  let b = trimExact(deriv)
  while (b.length) {
    const step = divide(a, b)
    if (!step) return null
    // Scaling to a leading 1 keeps the fractions short.
    const lead = step.r[step.r.length - 1]
    const r = step.r.map((c) => X.div(c, lead))
    if (r.some((c) => !c)) return null
    ;[a, b] = [b, r as Exact[]]
  }
  if (a.length < 2) return whole
  return divide(whole, a)?.q ?? null
}

export interface ComplexRoot { re: number; im: number }
/** The non-real roots of a polynomial without repeated factors (Aberth's method), as conjugate pairs. */
export function complexRoots(coefs: readonly number[]): ComplexRoot[] {
  const n = coefs.length - 1
  if (n < 2) return []
  const c = coefs.map((k) => k / coefs[n])
  const mul = (a: ComplexRoot, b: ComplexRoot): ComplexRoot => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re })
  const div = (a: ComplexRoot, b: ComplexRoot): ComplexRoot => { const d = b.re * b.re + b.im * b.im; return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d } }
  const value = (k: readonly number[], z: ComplexRoot) => k.reduceRight<ComplexRoot>((s, x) => { const m = mul(s, z); return { re: m.re + x, im: m.im } }, { re: 0, im: 0 })
  const d = slope(c)
  const radius = 1 + Math.max(...c.slice(0, -1).map(Math.abs))
  const zs: ComplexRoot[] = Array.from({ length: n }, (_, i) => { const t = (2 * Math.PI * i) / n + 0.4; return { re: radius * 0.6 * Math.cos(t), im: radius * 0.6 * Math.sin(t) } })
  for (let iter = 0; iter < 400; iter++) {
    let moved = 0
    zs.forEach((z, i) => {
      const y = value(c, z)
      if (y.re === 0 && y.im === 0) return
      const w = div(y, value(d, z))
      const s = zs.reduce<ComplexRoot>((t, o, j) => { if (j === i) return t; const q = div({ re: 1, im: 0 }, { re: z.re - o.re, im: z.im - o.im }); return { re: t.re + q.re, im: t.im + q.im } }, { re: 0, im: 0 })
      const m = mul(w, s)
      const step = div(w, { re: 1 - m.re, im: -m.im })
      if (!Number.isFinite(step.re) || !Number.isFinite(step.im)) return
      zs[i] = { re: z.re - step.re, im: z.im - step.im }
      moved = Math.max(moved, Math.hypot(step.re, step.im) / (1 + Math.hypot(zs[i].re, zs[i].im)))
    })
    if (moved < 1e-15) break
  }
  const tidy = (x: number) => (Math.abs(x) < 1e-13 * radius ? 0 : snap(x, 1e-13))
  return zs.filter((z) => z.im > 1e-9 * Math.max(1, Math.hypot(z.re, z.im))).sort((a, b) => a.re - b.re)
    .flatMap((z) => { const [re, im] = [tidy(z.re), tidy(z.im)]; return [{ re, im }, { re, im: -im }] })
}

// ------------------------------------------------------------- everything else

export interface Stretch { lo: number; hi: number; loClosed: boolean; hiClosed: boolean }
export interface Found { roots: number[]; stretches: Stretch[]; /** Both sides agree at every sample. */ always: boolean }

/** Whether two computed sides are equal up to rounding. */
const agree = (l: number, r: number): boolean => l === r || Math.abs(l - r) <= 1e-14 * Math.max(Math.abs(l), Math.abs(r))

/**
 * Solutions of l(x) = r(x) at the given ascending sample points: crossings, tangencies, roots at the
 * edge of the domain, and whole stretches where the sides coincide, as in |x| = x.
 */
export function searchRoots(l: Fn1, r: Fn1, xs: readonly number[]): Found {
  const f: Fn1 = (x) => l(x) - r(x)
  const ls = xs.map(l)
  const rs = xs.map(r)
  const ys = xs.map((_, i) => ls[i] - rs[i])
  const ok = ys.map(Number.isFinite)
  const zero = xs.map((_, i) => ok[i] && agree(ls[i], rs[i]))
  const same = (x: number) => { const [a, b] = [l(x), r(x)]; return Number.isFinite(a - b) && agree(a, b) }
  const roots: number[] = []
  const stretches: Stretch[] = []
  const n = xs.length

  const add = (x: number, crossing = false) => {
    // Prefer the tidy neighbour when it solves the equation at least as well.
    const [a, b] = [l(x), r(x)]
    let best = x
    for (const tol of [1e-6, 1e-9]) {
      const s = snap(x, tol)
      if (s === x) continue
      const y = f(s)
      const noise = 1e-14 * Math.max(Math.abs(a), Math.abs(b))
      // sin(x)/x reaches 1 only at its hole. A true crossing beside a hole, as in ln(x) = −50, is no such case.
      if (!Number.isFinite(y) && Math.abs(s - x) <= (crossing ? Math.max(1e-300, 1e-15 * Math.abs(s)) : 1e-9 * Math.max(1, Math.abs(x)))) return
      if (Math.abs(y) <= Math.max(Math.abs(a - b), noise)) { best = s; break }
    }
    if (!Number.isFinite(f(best))) return
    if (!roots.some((o) => Math.abs(o - best) <= 1e-9 * Math.max(1, Math.abs(best)))) roots.push(best)
  }

  /** Crossing between a and b: a true root shrinks towards 0, a jump or a pole does not. */
  const cross = (a: number, b: number) => {
    const x = bisect(f, a, b)
    const y = Math.abs(f(x))
    const start = Math.max(Math.abs(f(a)), Math.abs(f(b)))
    // At a vertical tangent, as in ∛(x − 1), even neighbouring doubles leave a visible remainder.
    const near = 1e-8 * Math.max(1, Math.abs(x))
    if (y <= 1e-7 * start || agree(l(x), r(x)) || y <= 0.01 * Math.min(Math.abs(f(x - near)), Math.abs(f(x + near)))) {
      // floor(x) = 1000 is met along a whole step, found here only by its edge.
      const d = Math.min(0.25, (b - a) / 16)
      const side = [x - d, x + d].find((t) => same(t) && same(x + (t - x) / 2))
      if (side !== undefined) stretch(side, side)
      else add(x, true)
    }
  }

  /** Last point from `inside` towards `outside` where the test still holds. */
  const edge = (test: (x: number) => boolean, inside: number, outside: number): number => {
    let [p, q] = [inside, outside]
    for (let i = 0; i < 200; i++) { const m = p + (q - p) / 2; if (m === p || m === q) break; if (test(m)) p = m; else q = m }
    return p
  }

  /** Records the stretch around [a, b] on which both sides agree, unless that is only lost precision. */
  const stretch = (a: number, b: number) => {
    const reach = (from: number, dir: 1 | -1): { x: number; closed: boolean } => {
      const limit = dir > 0 ? xs[n - 1] : xs[0]
      let step = 1e-6 * Math.max(1, Math.abs(from))
      let inside = from
      let outside: number
      for (;;) {
        outside = inside + dir * step
        if ((outside - limit) * dir >= 0) { if (same(limit)) return { x: dir * Infinity, closed: false }; outside = limit; break }
        if (!same(outside)) break
        inside = outside
        step *= 2
      }
      const x = edge(same, inside, outside)
      const tidy = snap(x, 1e-9)
      return { x: Math.abs(tidy - x) < 0.001 * Math.abs(x - from) || same(tidy) ? tidy : x, closed: same(tidy) }
    }
    const [p, q] = [reach(a, -1), reach(b, 1)]
    if (stretches.some((s) => s.lo <= a && s.hi >= b)) return
    // e^x + 1 = 1 holds to the last digit for very negative x without ever being true, and so does
    // cos(x) = 1 around 0. There the sides part gradually; where they truly coincide, they part at once.
    const width = Number.isFinite(q.x - p.x) ? q.x - p.x : 0
    const past = ([p, q] as const).map(({ x }, i) => {
      if (!Number.isFinite(x)) return Infinity
      const t = x + (i ? 0.01 : -0.01) * Math.min(width || Infinity, Math.max(1, Math.abs(x)))
      return Math.abs(f(t)) / Math.max(Math.abs(l(t)), Math.abs(r(t)))
    })
    if (past.some((y) => y < 1e-12)) {
      if (width && !past.some(Number.isNaN) && same((p.x + q.x) / 2)) add((p.x + q.x) / 2)
      return
    }
    stretches.push({ lo: p.x, hi: q.x, loClosed: p.closed, hiClosed: q.closed })
  }

  for (let i = 0; i < n; i++) {
    if (zero[i]) {
      let j = i
      while (j + 1 < n && zero[j + 1]) j++
      // Both sides underflowing to 0 far from the origin is not a solution.
      const outside = [i - 1, j + 1].filter((k) => k >= 0 && k < n && ok[k])
      const underflow = ls[i] === 0 && rs[i] === 0 && outside.some((k) => ys[k] !== 0 && Math.abs(ys[k]) < 1e-200)
      if (!underflow) {
        const wide = j > i || [i - 1, i + 1].some((k) => k >= 0 && k < n && same(xs[i] + (xs[k] - xs[i]) / 2) && same(xs[i] + (xs[k] - xs[i]) / 4))
        if (wide && (j === i || same((xs[i] + xs[i + 1]) / 2))) stretch(xs[i], xs[j])
        else for (let k = i; k <= j; k++) add(xs[k])
      }
      i = j
      continue
    }
    if (i === 0) continue
    if (ok[i] !== ok[i - 1] && !zero[i - 1]) {
      // The domain begins or ends here; √(x − 1/3) = 0 has its only root right at the edge.
      const [inn, out] = ok[i] ? [i, i - 1] : [i - 1, i]
      const x = edge((t) => Number.isFinite(f(t)), xs[inn], xs[out])
      const y = f(x)
      // Measured close by as well, since the sample itself may sit next to a pole.
      const nearby = Math.min(...[1, 0.1, 0.01].map((k) => Math.abs(f(x + k * (xs[inn] - x)))))
      if (Math.abs(y) <= 1e-6 * nearby || agree(l(x), r(x))) add(x)
      else if (y * ys[inn] < 0) cross(Math.min(x, xs[inn]), Math.max(x, xs[inn]))
      continue
    }
    if (!ok[i] || !ok[i - 1] || zero[i - 1]) continue
    if (ys[i] * ys[i - 1] < 0) { cross(xs[i - 1], xs[i]); continue }
    const [a, b, c] = [ys[i - 2], ys[i - 1], ys[i]].map(Math.abs)
    if (i < 2 || !ok[i - 2] || zero[i - 2] || !(b <= a && b <= c) || ys[i - 2] * ys[i - 1] < 0) continue
    if (Math.max(a, c) - b <= 1e-13 * (Math.abs(ls[i - 1]) + Math.abs(rs[i - 1]))) continue // level up to rounding
    // The curve dips towards 0 without a change of sign: it may touch, cross twice, or turn back.
    const sign = Math.sign(ys[i - 1])
    const dip: Fn1 = (t) => sign * f(t)
    let m = minimize(dip, xs[i - 2], xs[i])
    if (dip(m) < 0 && !same(m)) { cross(xs[i - 2], m); cross(m, xs[i]); continue }
    // Golden section only resolves √ε; the zero of the slope is far sharper.
    const h = 1e-4 * (xs[i] - xs[i - 2])
    const incline: Fn1 = (t) => dip(t + h) - dip(t - h)
    const [p, q] = [m - 40 * h, m + 40 * h]
    if (incline(p) * incline(q) < 0) { const z = refineRoot(incline, p, q); if (Math.abs(dip(z)) <= Math.abs(dip(m)) + 1e-15 * Math.abs(l(m))) m = z }
    if (Math.abs(dip(m)) <= 1e-12 * Math.max(Math.abs(l(m)), Math.abs(r(m))) || Math.abs(dip(m)) <= 1e-13 * Math.min(a, c)) add(m)
  }
  roots.sort((p, q) => p - q)
  const kept = roots.filter((x) => !stretches.some((s) => x >= s.lo && x <= s.hi))
  return { roots: kept, stretches, always: zero.every(Boolean) }
}
