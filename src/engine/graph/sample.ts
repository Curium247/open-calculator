import type { Fn1 } from '../numeric'

/** World-space polylines, flat as x,y,x,y…; one array per unbroken stretch. */
export type Polyline = number[]

/**
 * Samples y = f(t) between a and b. Where neighbouring samples jump, bisection decides
 * between "steep but continuous" and "broken"; where f starts or stops existing, it
 * finds the edge, so √x really touches the origin.
 */
export function sampleFunction(f: Fn1, a: number, b: number, count: number, jump: number): Polyline[] {
  const out: Polyline[] = []
  let line: Polyline = []
  const flush = () => { if (line.length > 2) out.push(line); line = [] }
  const h = (b - a) / count
  let [px, py] = [a, f(a)]
  if (Number.isFinite(py)) line.push(px, py)

  const edge = (inside: number, outside: number): number => {
    for (let i = 0; i < 40; i++) {
      const m = (inside + outside) / 2
      if (Number.isFinite(f(m))) inside = m; else outside = m
    }
    return inside
  }
  /** Closes in on a jump. A real break keeps its height however small the interval gets. */
  const broken = (x0: number, y0: number, x1: number, y1: number): boolean => {
    let [l, yl, r, yr] = [x0, y0, x1, y1]
    const first = Math.abs(y1 - y0)
    for (let i = 0; i < 26; i++) {
      const m = (l + r) / 2
      const ym = f(m)
      if (!Number.isFinite(ym)) return true
      if (Math.abs(ym - yl) >= Math.abs(yr - ym)) { r = m; yr = ym } else { l = m; yl = ym }
      const d = Math.abs(yr - yl)
      if (d < jump * 0.5 && d < first * 0.25) return false
      if (d > first * 8) return true
    }
    return Math.abs(yr - yl) > first * 0.2
  }

  for (let i = 1; i <= count; i++) {
    const x = i === count ? b : a + i * h
    const y = f(x)
    const [was, is] = [Number.isFinite(py), Number.isFinite(y)]
    if (was && !is) { const e = edge(px, x); line.push(e, f(e)); flush() }
    else if (!was && is) { const e = edge(x, px); flush(); if (e !== x) line.push(e, f(e)); line.push(x, y) }
    else if (is) {
      if (Math.abs(y - py) > jump && broken(px, py, x, y)) flush()
      line.push(x, y)
    }
    px = x
    py = y
  }
  flush()
  return out
}

/** Parametric or polar path over [a, b]; breaks on undefined points and on leaps past the viewport. */
export function samplePath(at: (t: number) => [number, number], a: number, b: number, count: number, leap: number): Polyline[] {
  const out: Polyline[] = []
  let line: Polyline = []
  const flush = () => { if (line.length > 2) out.push(line); line = [] }
  for (let i = 0; i <= count; i++) {
    const [x, y] = at(a + ((b - a) * i) / count)
    if (!Number.isFinite(x) || !Number.isFinite(y)) { flush(); continue }
    const n = line.length
    if (n && Math.hypot(x - line[n - 2], y - line[n - 1]) > leap) flush()
    line.push(x, y)
  }
  flush()
  return out
}

/** How many turns a polar curve needs before it repeats. */
export function polarTurns(f: Fn1, turn: number): number {
  const probe = [0.13, 0.91, 1.7, 2.6, 3.9, 5.2].map((k) => (k / 6.283) * turn)
  for (const n of [1, 2, 3, 4, 6]) {
    if (probe.every((p) => { const [u, v] = [f(p), f(p + n * turn)]; return (Number.isNaN(u) && Number.isNaN(v)) || Math.abs(u - v) < 1e-7 * Math.max(1, Math.abs(u)) })) return n
  }
  return 6
}
