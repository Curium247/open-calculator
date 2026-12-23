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

  /** The curve's last point before it stops existing. */
  const edge = (from: number, outside: number): [number, number] => {
    let inside = from
    for (let i = 0; i < 40; i++) {
      const m = (inside + outside) / 2
      if (Number.isFinite(f(m))) inside = m; else outside = m
    }
    const y = f(inside)
    // ln x falls for ever, yet floating point runs out near −30. Equal growth per decade gives it away.
    const [y1, y2, y3] = [1e-3, 1e-6, 1e-9].map((k) => f(inside + (from - inside) * k))
    const log = Math.abs(y3 - y2 - (y2 - y1)) < 0.02 * Math.abs(y2 - y1) && Math.abs(y2 - y1) > 1e-6 * Math.abs(y1)
    return [inside, log ? y + (y2 - y1) * 1e9 : y]
  }
  /** Closes in on a jump. A real break keeps its height however small the interval gets; its two sides are returned. */
  const broken = (x0: number, y0: number, x1: number, y1: number): [left: [number, number], right: [number, number]] | null => {
    let [l, yl, r, yr] = [x0, y0, x1, y1]
    const first = Math.abs(y1 - y0)
    for (let i = 0; i < 26; i++) {
      const m = (l + r) / 2
      const ym = f(m)
      if (!Number.isFinite(ym)) return [edge(l, m), edge(r, m)]
      if (Math.abs(ym - yl) >= Math.abs(yr - ym)) { r = m; yr = ym } else { l = m; yl = ym }
      const d = Math.abs(yr - yl)
      if (d < jump * 0.5 && d < first * 0.25) return null
    }
    return Math.abs(yr - yl) > first * 0.2 ? [[l, yl], [r, yr]] : null
  }

  for (let i = 1; i <= count; i++) {
    const x = i === count ? b : a + i * h
    const y = f(x)
    const [was, is] = [Number.isFinite(py), Number.isFinite(y)]
    if (was && !is) { line.push(...edge(px, x)); flush() }
    else if (!was && is) { const e = edge(x, px); flush(); if (e[0] !== x) line.push(...e); line.push(x, y) }
    else if (is) {
      // Follow both sides right up to the break, so a branch of tan x reaches the edge of the view.
      const gap = Math.abs(y - py) > jump ? broken(px, py, x, y) : null
      if (gap) { line.push(...gap[0]); flush(); line.push(...gap[1]) }
      line.push(x, y)
    }
    px = x
    py = y
  }
  flush()
  return out
}

/** What a path needs to know about the screen: its bounds and the size of a pixel. */
export interface Frame { x0: number; x1: number; y0: number; y1: number; ux: number; uy: number }

/**
 * Parametric or polar path over [a, b]. Steps that are long on screen are halved until they
 * are short, so curves stay smooth at any zoom; a step that never gets short is a break.
 * `budget` limits the extra points: a spiral seen from afar would need millions for a solid blot.
 * Once it is spent the path ends if `finish` is false, and goes on in unrefined steps otherwise.
 */
export function samplePath(at: (t: number) => [number, number], a: number, b: number, count: number, v: Frame, gap = 5, budget = 60_000, finish = true): Polyline[] {
  const out: Polyline[] = []
  let line: Polyline = []
  const flush = () => { if (line.length > 2) out.push(line); line = [] }
  let left = budget
  type P = [number, number]
  const ok = (p: P) => Number.isFinite(p[0]) && Number.isFinite(p[1])
  const [mx, my] = [(v.x1 - v.x0) / 2, (v.y1 - v.y0) / 2]
  /** Both ends beyond the same side of the view, so whatever lies between cannot be seen. */
  const away = (p: P, q: P) =>
    (p[0] < v.x0 - mx && q[0] < v.x0 - mx) || (p[0] > v.x1 + mx && q[0] > v.x1 + mx) || (p[1] < v.y0 - my && q[1] < v.y0 - my) || (p[1] > v.y1 + my && q[1] > v.y1 + my)
  const step = (t0: number, p: P, t1: number, q: P, depth: number): void => {
    if (left <= 0 && !finish) return
    const far = (r: P) => Math.hypot((r[0] - p[0]) / v.ux, (r[1] - p[1]) / v.uy) > gap
    // A long step can span whole turns and end where it began, so look inside before trusting it.
    const turned = () => { if (finish || depth < 36) return false; left--; const m = at(t0 + (t1 - t0) * 0.382); return ok(m) && far(m) }
    if ((!far(q) && !turned()) || away(p, q)) { line.push(...q); return }
    const t = (t0 + t1) / 2
    if (!depth || t === t0 || t === t1) { flush(); line.push(...q); return }
    if (left-- <= 0) { line.push(...q); return }
    const m = at(t)
    if (ok(m)) { step(t0, p, t, m, depth - 1); step(t, m, t1, q, depth - 1) } else { flush(); line.push(...q) }
  }
  const edge = (inside: number, outside: number): P => {
    for (let i = 0; i < 40; i++) { const m = (inside + outside) / 2; if (ok(at(m))) inside = m; else outside = m }
    return at(inside)
  }
  let [t0, p] = [a, at(a)]
  if (ok(p)) line.push(...p)
  for (let i = 1; i <= count && (finish || left > 0); i++) {
    const t1 = a + ((b - a) * i) / count
    const q = at(t1)
    if (ok(p) && ok(q)) step(t0, p, t1, q, 40)
    else if (ok(p)) { line.push(...edge(t0, t1)); flush() }
    else if (ok(q)) { flush(); line.push(...edge(t1, t0), ...q) }
    t0 = t1
    p = q
  }
  flush()
  return out
}

/** How many turns a polar curve needs before it repeats. */
export function polarTurns(f: Fn1, turn: number): number {
  const probe = [0.13, 0.91, 1.7, 2.6, 3.9, 5.2].map((k) => (k / 6.283) * turn)
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12]) {
    if (probe.every((p) => { const [u, v] = [f(p), f(p + n * turn)]; return (Number.isNaN(u) && Number.isNaN(v)) || Math.abs(u - v) < 1e-7 * Math.max(1, Math.abs(u)) })) return n
  }
  return 6
}
