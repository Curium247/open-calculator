import { derivative, findRoots, minimize, refineRoot, snap, type Fn1 } from '../numeric'

export type FeatureKind = 'root' | 'yIntercept' | 'max' | 'min' | 'inflection' | 'intersection' | 'hole'
export interface Feature { kind: FeatureKind; x: number; y: number }
export interface Features { points: Feature[]; vertical: number[]; horizontal: number[]; oblique: { m: number; b: number }[] }

/** Rounds to a nearby tidy value when f barely notices the difference. */
const tidy = (f: Fn1, x: number, span: number): number => {
  const s = snap(x, 1e-6)
  if (s === x) return x
  const [a, b] = [f(s), f(x)]
  return Number.isFinite(a) && Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b), span) ? s : x
}

/** Roots, extrema, inflections and asymptotes of y = f(x) inside [a, b]. */
export function analyze(f: Fn1, a: number, b: number): Features {
  const w = b - a
  const N = 900
  const points: Feature[] = []
  const add = (kind: FeatureKind, x: number, y = f(x)) => {
    if (!Number.isFinite(y)) return
    if (!points.some((p) => p.kind === kind && Math.abs(p.x - x) < w * 1e-3)) points.push({ kind, x, y: Math.abs(y) < 1e-10 * Math.max(1, w) ? 0 : y })
  }

  const xs = Array.from({ length: N + 1 }, (_, i) => a + (w * i) / N)
  const ys = xs.map(f)
  const flat = ys.every((y) => Math.abs(y - ys[0]) < 1e-12 * Math.max(1, Math.abs(ys[0])))
  const vertical = poles(f, xs, ys, w)
  const nearPole = (x: number) => vertical.some((p) => Math.abs(p - x) < (w / N) * 1.5)

  if (!flat) {
    const roots = findRoots(f, a, b, N)
    // A curve lying on the axis over an interval has no meaningful isolated roots.
    const runs = (r: number) => f(r - w / N / 3) === 0 || f(r + w / N / 3) === 0
    if (roots.length < N / 8) roots.filter((r) => !nearPole(r) && !runs(r)).slice(0, 60).forEach((r) => add('root', tidy(f, r, 0), 0))

    const slope = (x: number) => derivative(f, x)
    for (let i = 1; i < N; i++) {
      const [p, q, r] = [ys[i - 1], ys[i], ys[i + 1]]
      if (![p, q, r].every(Number.isFinite) || nearPole(xs[i])) continue
      const isMax = q >= p && q >= r && (q > p || q > r)
      const isMin = q <= p && q <= r && (q < p || q < r)
      if (!isMax && !isMin) continue
      const eps = 1e-13 * Math.max(1, Math.abs(q))
      if (Math.max(Math.abs(q - p), Math.abs(q - r)) < eps) continue
      let x = minimize(isMax ? (t) => -f(t) : f, xs[i - 1], xs[i + 1])
      // Golden section only resolves √ε; the derivative's zero is far sharper where it exists.
      const [d1, d2] = [slope(xs[i - 1]), slope(xs[i + 1])]
      if (d1 * d2 < 0) {
        const z = refineRoot(slope, xs[i - 1], xs[i + 1])
        if (Math.abs(z - x) < (w / N) * 0.05) x = z
      }
      add(isMax ? 'max' : 'min', tidy(f, x, 0))
      if (points.length > 90) break
    }
    inflections(f, xs, ys, nearPole).forEach((x) => add('inflection', tidy(f, x, 0)))
  }
  if (a <= 0 && b >= 0) add('yIntercept', 0)

  return { points, vertical, ...ends(f, w) }
}

function poles(f: Fn1, xs: number[], ys: number[], w: number): number[] {
  const out: number[] = []
  const push = (x: number) => {
    const s = snap(x, 1e-6)
    const v = Math.abs(s - x) < 1e-5 * Math.max(1, Math.abs(x)) ? s : x
    if (!out.some((o) => Math.abs(o - v) < w * 2e-3)) out.push(v)
  }
  const blowsUp = (x: number, side: number) => {
    const h = w * 1e-4
    const [y1, y2, y3] = [f(x + side * h), f(x + (side * h) / 10), f(x + (side * h) / 100)].map(Math.abs)
    // Powers grow ×10 per step; logarithms grow by a constant ≈ 2.3 per step.
    return (y2 > 1.8 * y1 && y3 > 1.8 * y2) || (y3 > y2 && y2 > y1 && Math.abs(y3 - y2 - (y2 - y1)) < 0.02 * (y3 - y2) && y3 - y2 > 0.1)
  }
  for (let i = 1; i < xs.length && out.length < 40; i++) {
    const [p, q] = [ys[i - 1], ys[i]]
    const [fp, fq] = [Number.isFinite(p), Number.isFinite(q)]
    if (fp && fq) {
      const next = ys[i + 1]
      const prev = ys[i - 2]
      const jump = p * q < 0 && Math.abs(q - p) > 4 * Math.max(Math.abs(p - (prev ?? p)), Math.abs((next ?? q) - q), 1e-12) * 0.25
      const spike = p * q > 0 && prev !== undefined && next !== undefined && Math.abs(p) > Math.abs(prev) && Math.abs(q) > Math.abs(next)
      if (!jump && !spike) continue
      const x = minimize((t) => { const y = Math.abs(f(t)); return Number.isFinite(y) ? -y : -Infinity }, xs[i - 1], xs[i])
      if (blowsUp(x, 1) && blowsUp(x, -1)) push(x)
    } else if (fp !== fq) {
      // Edge of the domain: ln x at 0 is an asymptote, √x at 0 is not.
      let [lo, hi] = fp ? [xs[i - 1], xs[i]] : [xs[i], xs[i - 1]]
      for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (Number.isFinite(f(m))) lo = m; else hi = m }
      const side = fp ? -1 : 1
      if (blowsUp(hi, side)) push(hi)
    }
  }
  return out
}

function inflections(f: Fn1, xs: number[], ys: number[], nearPole: (x: number) => boolean): number[] {
  const w = xs[xs.length - 1] - xs[0]
  const h = w / 4000
  const d2 = (x: number) => (f(x + h) - 2 * f(x) + f(x - h)) / (h * h)
  const size = Math.max(...ys.filter(Number.isFinite).map(Math.abs).filter((y) => y < 1e6), 1e-9)
  // Second differences are noisy: demand a clear sign change over a wide enough base.
  const noise = (1e-15 * size) / (h * h) * 40
  const step = 6
  const out: number[] = []
  for (let i = step; i + step < xs.length && out.length < 30; i += step) {
    const [a, b] = [xs[i - step], xs[i]]
    if (nearPole(a) || nearPole(b)) continue
    const [p, q] = [d2(a), d2(b)]
    if (Math.abs(p) < noise && i > step) continue
    let end = b
    let val = q
    // An exact zero on a grid point still counts if the sign flips just after it.
    if (Math.abs(q) < noise) { end = b + (b - a) * 0.5; val = d2(end) }
    if (!(p * val < 0) || Math.min(Math.abs(p), Math.abs(val)) < noise) continue
    const x = refineRoot(d2, a, end)
    if (Math.abs(d2(x)) < Math.max(Math.abs(p), Math.abs(val)) && !out.some((o) => Math.abs(o - x) < w * 2e-3)) out.push(x)
  }
  return out
}

/** Horizontal and slanted asymptotes, read off far from the origin. */
function ends(f: Fn1, w: number): { horizontal: number[]; oblique: { m: number; b: number }[] } {
  const horizontal: number[] = []
  const oblique: { m: number; b: number }[] = []
  const R = Math.max(1e4, w * 100)
  for (const s of [1, -1]) {
    const [x1, x2, x3] = [s * R, s * R * 3, s * R * 9]
    const [y1, y2, y3] = [f(x1), f(x2), f(x3)]
    if (![y1, y2, y3].every(Number.isFinite)) continue
    const m = (y3 - y2) / (x3 - x2)
    const m0 = (y2 - y1) / (x2 - x1)
    if (Math.abs(m) < 1e-6 && Math.abs(y3 - y2) < 1e-3 && Math.abs(y3 - y2) <= Math.abs(y2 - y1) + 1e-15) {
      // Tails usually decay like 1/x, so one Richardson step sharpens the estimate.
      const L = snap(y3 + (y3 - y2) / 2, 1e-4)
      // Skip constants and oscillations, which have no asymptote to show.
      const approaching = Math.abs(f(s * 3) - L) > 1e-9 && [0.31, 0.57, 0.83].every((k) => Math.abs(f(x3 * k) - L) < 1e-3 * Math.max(1, Math.abs(L)))
      if (approaching && !horizontal.some((h) => Math.abs(h - L) < 1e-6)) horizontal.push(L)
    } else if (Math.abs(m - m0) < 1e-6 * Math.max(1, Math.abs(m)) && Math.abs(m) > 1e-3 && Math.abs(m) < 1e3) {
      const slope = snap(m, 1e-5)
      const b = snap(y3 - slope * x3, 1e-2)
      const curved = Math.abs(f(s * 2.3) - (slope * s * 2.3 + b)) > 1e-6
      const settles = [0.713187, 0.387129, 0.912345].every((k) => Math.abs(f(x3 * k) - (slope * x3 * k + b)) < 1e-2)
      if (curved && settles && !oblique.some((o) => Math.abs(o.m - slope) < 1e-6 && Math.abs(o.b - b) < 1e-4)) oblique.push({ m: slope, b })
    }
  }
  return { horizontal, oblique }
}

export function intersections(f: Fn1, g: Fn1, a: number, b: number): Feature[] {
  const h = (x: number) => f(x) - g(x)
  const roots = findRoots(h, a, b, 900)
  if (roots.length > 100) return []
  return roots.map((r) => { const x = tidy(h, r, 0); return { kind: 'intersection', x, y: snap(f(x), 1e-9) } })
}
