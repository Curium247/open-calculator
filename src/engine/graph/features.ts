import { derivative, findRoots, minimize, refineRoot, snap, type Fn1 } from '../numeric'

export type FeatureKind = 'root' | 'yIntercept' | 'max' | 'min' | 'inflection' | 'intersection' | 'hole'
export interface Feature { kind: FeatureKind; x: number; y: number }
export interface Features { points: Feature[]; vertical: number[]; horizontal: number[]; oblique: { m: number; b: number }[] }

/** Past this many of one kind the dots only cover the curve; a part of them would be misleading. */
const CROWD = 112

/** Rounds to a nearby tidy value when f barely notices the difference. */
const tidy = (f: Fn1, x: number, span: number): number => {
  const s = snap(x, 1e-6)
  if (s === x) return x
  const [a, b] = [f(s), f(x)]
  return Number.isFinite(a) && Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b), span) ? s : x
}

/** Overflow is still a height, just a very large one; NaN alone means "undefined". */
const height = (y: number): number => (y === Infinity ? Number.MAX_VALUE : y === -Infinity ? -Number.MAX_VALUE : y)

/**
 * Closes in on the largest change between two samples. On a continuous curve it melts away
 * as the interval shrinks; where it stays, the curve jumps, and that is the x returned.
 */
function jumpIn(f: Fn1, x0: number, y0: number, x1: number, y1: number): number | null {
  let [l, yl, r, yr] = [x0, height(y0), x1, height(y1)]
  const first = Math.abs(yr / 2 - yl / 2)
  if (!(first > 1e-9 * Math.max(Math.abs(yl), Math.abs(yr)))) return null
  for (let i = 0; i < 60; i++) {
    const m = (l + r) / 2
    if (m <= l || m >= r) break
    const ym = height(f(m))
    if (Number.isNaN(ym)) return m
    if (Math.abs(ym / 2 - yl / 2) >= Math.abs(yr / 2 - ym / 2)) { r = m; yr = ym } else { l = m; yl = ym }
    if (Math.abs(yr / 2 - yl / 2) < first * 0.05) return null
  }
  return (l + r) / 2
}

/** Every jump and pole that falls between neighbouring samples, by the index of the right-hand sample. */
function jumps(f: Fn1, xs: number[], ys: number[]): Map<number, number> {
  const out = new Map<number, number>()
  const d = (i: number) => height(ys[i]) / 2 - height(ys[i - 1]) / 2
  for (let i = 1; i < xs.length; i++) {
    if (Number.isNaN(ys[i]) || Number.isNaN(ys[i - 1])) continue
    const [before, here, after] = [i > 1 ? d(i - 1) : NaN, d(i), i + 1 < xs.length ? d(i + 1) : NaN]
    // A step in line with its neighbours belongs to a smooth stretch.
    if (before * after > 0 && here >= Math.min(before, after) && here <= Math.max(before, after)) continue
    const x = jumpIn(f, xs[i - 1], ys[i - 1], xs[i], ys[i])
    if (x !== null) out.set(i, x)
  }
  return out
}

/** Where f leaps or blows up between a and b, in order. */
export function jumpsIn(f: Fn1, a: number, b: number, samples = 900): number[] {
  const xs = Array.from({ length: samples + 1 }, (_, i) => a + ((b - a) * i) / samples)
  return [...jumps(f, xs, xs.map(f)).values()]
}

/** Last defined point between a defined and an undefined one. */
function domainEdge(f: Fn1, inside: number, outside: number): number {
  for (let k = 0; k < 80; k++) {
    const m = (inside + outside) / 2
    if (m === inside || m === outside) break
    if (Number.isNaN(f(m))) outside = m; else inside = m
  }
  return inside
}

/** Where f(x) = 0 on [a, b], including zeros at the very edge of the domain, such as √x at 0. */
export function rootsOf(f: Fn1, a: number, b: number, samples = 900): number[] {
  const cell = (b - a) / samples
  // A jump across zero changes sign too, but |f| never gets small there.
  const out = findRoots(f, a, b, samples).filter((r) => {
    const y = Math.abs(f(r))
    const near = [f(r - cell / 2), f(r + cell / 2)].map(Math.abs).filter(Number.isFinite)
    if (y === 0 || !near.length) return true
    if (y > 1e-4 * Math.max(...near)) return false
    // One side of a jump may only approach 0, as x² − 1 for x < 1 does; the join itself must reach it.
    const beside = [f(r - cell * 1e-4), f(r + cell * 1e-4)].map(Math.abs).filter(Number.isFinite)
    return !(Math.max(...beside) > 0.3 * Math.max(...near)) || Math.abs(f(snap(r, 1e-9))) <= y
  })
  let was = f(a)
  for (let i = 1; i <= samples; i++) {
    const [p, q] = [a + (i - 1) * cell, a + i * cell]
    const y = f(q)
    if (Number.isNaN(was) !== Number.isNaN(y)) {
      const inside = Number.isNaN(y) ? p : q
      const e = domainEdge(f, inside, Number.isNaN(y) ? q : p)
      const s = snap(e, 1e-9)
      const size = Math.max(Math.abs(Number.isNaN(y) ? was : y), 1e-300)
      // x·ln x also nears 0 at its edge, but it has no value at 0 itself.
      const zero = s === e || Math.abs(s - e) < 1e-9 * Math.max(1, Math.abs(e)) ? f(s) === 0 || Math.abs(f(s)) < 1e-6 * size : Math.abs(f(e)) < 1e-6 * size
      if (zero && !out.some((o) => Math.abs(o - s) < cell * 0.02 + 1e-9)) out.push(s)
    }
    was = y
  }
  return out.sort((p, q) => p - q)
}

/** Roots, extrema, inflections and asymptotes of y = f(x) inside [a, b]. */
export function analyze(f: Fn1, a: number, b: number): Features {
  const w = b - a
  const N = 900
  const cell = w / N
  const points: Feature[] = []
  const add = (kind: FeatureKind, x: number, y = f(x)) => {
    if (!Number.isFinite(y)) return
    if (!points.some((p) => p.kind === kind && Math.abs(p.x - x) < w * 1e-3)) points.push({ kind, x, y: Math.abs(y) < 1e-10 * Math.max(1, w) ? 0 : y })
  }

  const xs = Array.from({ length: N + 1 }, (_, i) => a + (w * i) / N)
  const ys = xs.map(f)
  const flat = ys.every((y) => Math.abs(y - ys[0]) < 1e-12 * Math.max(1, Math.abs(ys[0])))
  const breaks = flat ? new Map<number, number>() : jumps(f, xs, ys)
  const vertical = poles(f, xs, ys, w, breaks)
  const nearPole = (x: number) => vertical.some((p) => Math.abs(p - x) < cell * 1.5)

  if (!flat) {
    // A curve lying on the axis over an interval has no meaningful isolated roots.
    const runs = (r: number) => f(r - cell / 3) === 0 || f(r + cell / 3) === 0
    // Beside a pole only a real change of sign counts.
    const crosses = (r: number) => f(r - cell * 1e-3) * f(r + cell * 1e-3) < 0
    const roots = rootsOf(f, a, b, N).filter((r) => (!nearPole(r) || crosses(r)) && !runs(r))
    if (roots.length <= CROWD) roots.forEach((r) => add('root', tidy(f, r, 0), 0))
    const turns = extrema(f, xs, ys, breaks, nearPole)
    if (turns.length <= 2 * CROWD) turns.forEach((e) => add(e.kind, e.x))
    const bends = inflections(f, xs, ys, nearPole, breaks)
    if (bends.length <= CROWD) bends.forEach((x) => add('inflection', tidy(f, x, 0)))
  }
  if (a <= 0 && b >= 0) add('yIntercept', 0)

  return { points, vertical, ...ends(f, w) }
}

function extrema(f: Fn1, xs: number[], ys: number[], breaks: Map<number, number>, nearPole: (x: number) => boolean): { kind: 'max' | 'min'; x: number }[] {
  const out: { kind: 'max' | 'min'; x: number }[] = []
  const cell = xs[1] - xs[0]
  const slope = (x: number) => derivative(f, x)
  for (let i = 1; i + 1 < xs.length; i++) {
    // Two equal samples can straddle a turning point; a longer level stretch is not one.
    const j = ys[i + 1] === ys[i] ? i + 1 : i
    if (j + 1 >= xs.length) break
    const [p, q, r] = [ys[i - 1], ys[i], ys[j + 1]]
    if (![p, q, r].every(Number.isFinite) || nearPole(xs[i])) continue
    const isMax = q > p && q > r
    if (!isMax && !(q < p && q < r)) continue
    if (Math.max(Math.abs(q - p), Math.abs(q - r)) < 1e-13 * Math.max(1, Math.abs(q))) continue
    const kind = isMax ? 'max' : 'min'
    const better = (u: number, v: number) => (isMax ? u >= v : u <= v)
    const [lo, hi] = [xs[i - 1], xs[j + 1]]

    let jump: number | undefined
    for (let k = i; k <= j + 1; k++) jump ??= breaks.get(k)
    if (jump !== undefined) {
      // Next to a jump the curve may only approach the highest or lowest value; it must be reached.
      const near = snap(jump, 1e-9)
      const at = [Math.abs(near - jump) < 1e-9 * Math.max(1, Math.abs(jump)) ? near : jump].find((x) => {
        const v = f(x)
        return Number.isFinite(v) && [1e-6, 1e-3, 0.02].every((k) => better(v, f(x - cell * k)) && better(v, f(x + cell * k)))
      })
      if (at !== undefined) out.push({ kind, x: at })
      continue
    }
    let x = minimize(isMax ? (t) => -f(t) : f, lo, hi)
    // Golden section only resolves √ε; the derivative's zero is far sharper where it exists.
    if (slope(lo) * slope(hi) < 0) {
      const z = refineRoot(slope, lo, hi)
      const slack = (isMax ? -1 : 1) * 1e-13 * Math.max(1, Math.abs(q))
      if (better(f(z), f(x) + slack)) x = z
    }
    out.push({ kind, x: tidy(f, x, 0) })
  }
  return out
}

function poles(f: Fn1, xs: number[], ys: number[], w: number, breaks: Map<number, number>): number[] {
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
    return y3 === Infinity || (y2 > 1.8 * y1 && y3 > 1.8 * y2) || (y3 > y2 && y2 > y1 && Math.abs(y3 - y2 - (y2 - y1)) < 0.02 * (y3 - y2) && y3 - y2 > 0.1)
  }
  for (let i = 1; i < xs.length && out.length < CROWD; i++) {
    const [p, q] = [ys[i - 1], ys[i]]
    const [fp, fq] = [!Number.isNaN(p), !Number.isNaN(q)]
    if (fp && fq) {
      const jump = breaks.get(i)
      if (jump !== undefined) {
        // One side is enough: e^(1/x) only blows up to the right of 0.
        if (blowsUp(jump, 1) || blowsUp(jump, -1)) push(jump)
        continue
      }
      const next = ys[i + 1]
      const prev = ys[i - 2]
      const spike = p * q > 0 && prev !== undefined && next !== undefined && Math.abs(p) > Math.abs(prev) && Math.abs(q) > Math.abs(next)
      if (!spike) continue
      const x = minimize((t) => { const y = Math.abs(f(t)); return Number.isFinite(y) ? -y : -Infinity }, xs[i - 1], xs[i])
      if (blowsUp(x, 1) && blowsUp(x, -1)) push(x)
    } else if (fp !== fq) {
      // Edge of the domain: ln x at 0 is an asymptote, √x at 0 is not.
      const edge = fp ? domainEdge(f, xs[i - 1], xs[i]) : domainEdge(f, xs[i], xs[i - 1])
      if (blowsUp(edge, fp ? -1 : 1)) push(edge)
    }
  }
  return out
}

function inflections(f: Fn1, xs: number[], ys: number[], nearPole: (x: number) => boolean, breaks: Map<number, number>): number[] {
  const w = xs[xs.length - 1] - xs[0]
  const h = w / 4000
  const d2 = (x: number) => (f(x + h) - 2 * f(x) + f(x - h)) / (h * h)
  // Fourth-order stencil, so the crossing is not shifted by the step size.
  const sharp = (x: number) => (16 * (f(x + h) + f(x - h)) - f(x + 2 * h) - f(x - 2 * h) - 30 * f(x)) / (12 * h * h)
  const size = Math.max(...ys.filter(Number.isFinite).map(Math.abs).filter((y) => y < 1e6), 1e-9)
  // Second differences are noisy: demand a clear sign change over a wide enough base.
  const noise = (1e-15 * size) / (h * h) * 40
  const step = 6
  /** At a corner such as |x² − 4| at 2 the slope leaps from one value to another; that is no inflection. */
  const corner = (x: number) => {
    const k = h * 2.5
    const s = Array.from({ length: 16 }, (_, i) => (f(x + (k * (i - 7)) / 8) - f(x + (k * (i - 8)) / 8)) / (k / 8))
    const mid = (a: number[]) => [...a].sort((p, q) => p - q)[4]
    const total = Math.max(...s) - Math.min(...s)
    return !(Math.abs(mid(s.slice(0, 8)) - mid(s.slice(8))) <= 0.5 * total) && total > noise * h
  }
  const jumpy = (from: number, to: number) => { for (let k = Math.max(1, from); k <= to; k++) if (breaks.has(k)) return true; return false }
  const out: number[] = []
  for (let i = step; i + step < xs.length; i += step) {
    const [a, b] = [xs[i - step], xs[i]]
    if (nearPole(a) || nearPole(b) || jumpy(i - step, i + step)) continue
    const [p, q] = [d2(a), d2(b)]
    if (Math.abs(p) < noise && i > step) continue
    let end = b
    let val = q
    // An exact zero on a grid point still counts if the sign flips just after it.
    if (Math.abs(q) < noise) { end = b + (b - a) * 0.5; val = d2(end) }
    if (!(p * val < 0) || Math.min(Math.abs(p), Math.abs(val)) < noise) continue
    let x = refineRoot(d2, a, end)
    if (!(Math.abs(d2(x)) < Math.max(Math.abs(p), Math.abs(val))) || corner(x)) continue
    if (sharp(x - 3 * h) * sharp(x + 3 * h) < 0) { const z = refineRoot(sharp, x - 3 * h, x + 3 * h); if (Math.abs(sharp(z)) < noise) x = z }
    if (!out.some((o) => Math.abs(o - x) < w * 2e-3)) out.push(x)
  }
  return out
}

/** Distances at which the ends of a curve are read; e^x needs the near ones, 1/√x the far ones. */
const FAR = [12, 24, 48, 1e3, 1e4, 1e5, 1e6, 1e7]

/** The value f settles on towards ±∞, or null. Two distances in a row must agree on it. */
function settles(f: Fn1, s: number, w: number): number | null {
  let last: number | null = null
  let best: { L: number; gap: number } | null = null
  for (const R of [...FAR, w * 1e2, w * 1e3, w * 1e4].sort((p, q) => p - q)) {
    const y = [R, 3 * R, 9 * R].map((x) => f(s * x))
    let L: number | null = null
    if (y.every(Number.isFinite)) {
      const [d1, d2] = [y[1] - y[0], y[2] - y[1]]
      const size = Math.max(1, Math.abs(y[2]))
      if (Math.abs(d2) <= 1e-12 * size) L = y[2]
      // Tails like c/xᵖ shrink geometrically over tripling distances, so Aitken's step lands on the limit.
      else if (d1 * d2 > 0 && Math.abs(d2) < 0.9 * Math.abs(d1) && Math.abs(d2) < 0.05 * size) L = y[2] - (d2 * d2) / (d2 - d1)
      // A fading wobble, as in sin(x)/x, has no trend to follow.
      else if (Math.max(Math.abs(d1), Math.abs(d2)) < 1e-4 * size) L = y[2]
    }
    if (L !== null && last !== null) {
      const gap = Math.abs(L - last)
      const tidied = snap(L, Math.min(1e-4, Math.max(1e-9, gap * 20)))
      if (gap < 1e-4 * Math.max(1, Math.abs(L)) && (!best || gap < best.gap) && approaches(f, s, R, tidied)) best = { L: tidied, gap }
    }
    last = L
  }
  return best?.L ?? null
}

/** Rules out constants, oscillation, and curves such as min(x, 3) that arrive and then stay put. */
function approaches(f: Fn1, s: number, R: number, L: number): boolean {
  const tol = 0.05 * Math.max(1, Math.abs(L))
  // Uneven spacing, so a periodic curve cannot hide behind its period.
  if (![2.713187, 4.387129, 6.912345, 8.318, 27.7].every((k) => { const d = Math.abs(f(s * R * k) - L); return Number.isNaN(d) || d < tol })) return false
  const far = Math.abs(f(s * 9 * R) - L)
  if (![2.713187, 4.387129, 6.912345].every((k) => Math.abs(f(s * R * k) - L) <= Math.max(1e-9, 40 * far, 0.02 * tol))) return false
  const off = (x: number) => { const y = f(s * x); return Number.isNaN(y) || Math.abs(y - L) > 1e-13 * Math.abs(L) }
  const end = 9 * R
  if (off(end)) return true
  let near = -1
  for (let i = 400; i > 0; i--) if (off((end * i) / 400)) { near = (end * i) / 400; break }
  if (near < 0) return false
  let level = near + end / 400
  for (let i = 0; i < 40; i++) { const m = (near + level) / 2; if (off(m)) near = m; else level = m }
  // A smooth tail fades out below the last digit; a kink or jump still has some way to go.
  return Math.abs(f(s * (near - near * 1e-3)) - L) < 1e-9 * Math.max(1, Math.abs(L))
}

/** Horizontal and slanted asymptotes, read off far from the origin. */
function ends(f: Fn1, w: number): { horizontal: number[]; oblique: { m: number; b: number }[] } {
  const horizontal: number[] = []
  const oblique: { m: number; b: number }[] = []
  for (const s of [1, -1]) {
    const L = settles(f, s, w)
    if (L !== null) { if (!horizontal.some((h) => Math.abs(h - L) < 1e-6)) horizontal.push(L); continue }
    for (const R of [1e6, 1e5, 1e2]) {
      const [y1, y2] = [f(s * R), f(s * 3 * R)]
      const raw = (y2 - y1) / (2 * s * R)
      if (!Number.isFinite(raw) || Math.abs(raw) < 1e-3 || Math.abs(raw) > 1e3) continue
      const m = Math.abs(snap(raw, 1e-5) - raw) < 1e-5 ? snap(raw, 1e-5) : raw
      const b = settles((x) => f(x) - m * x, s, w)
      if (b === null) continue
      if (!oblique.some((o) => Math.abs(o.m - m) < 1e-6 && Math.abs(o.b - b) < 1e-4)) oblique.push({ m, b })
      break
    }
  }
  return { horizontal, oblique }
}

export function intersections(f: Fn1, g: Fn1, a: number, b: number): Feature[] {
  const h = (x: number) => f(x) - g(x)
  const cell = (b - a) / 900
  const roots = rootsOf(h, a, b, 900).filter((r) => !(h(r - cell / 3) === 0 || h(r + cell / 3) === 0))
  if (roots.length > CROWD) return []
  return roots.map((r) => { const x = tidy(h, r, 0); return { kind: 'intersection', x, y: snap(f(x), 1e-9) } })
}
