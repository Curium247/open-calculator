import { minimize } from '../numeric'

type F2 = (x: number, y: number) => number
export type Segments = Float64Array

/** Fraction of the way from a to b where g is 0: a straight-line guess, after closing in if the values are lopsided. */
function zero(g: (t: number) => number, a: number, b: number): number {
  let [l, r] = [0, 1]
  for (let i = 0; i < 8 && Math.max(Math.abs(a), Math.abs(b)) > 30 * Math.min(Math.abs(a), Math.abs(b)) && a !== 0 && b !== 0; i++) {
    const m = (l + r) / 2
    const y = g(m)
    if (!Number.isFinite(y)) break
    if (y > 0 === a > 0) { l = m; a = y } else { r = m; b = y }
  }
  return l + ((r - l) * a) / (a - b)
}

/**
 * Zero set of F by marching squares: a coarse sweep finds the cells the curve passes
 * through and only those are subdivided, so detail costs work only where there is ink.
 */
export function contour(F: F2, x0: number, x1: number, y0: number, y1: number, nx: number, ny: number, refine = 4): Segments {
  const dx = (x1 - x0) / nx
  const dy = (y1 - y0) / ny
  const grid = new Float64Array((nx + 1) * (ny + 1))
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) grid[j * (nx + 1) + i] = F(x0 + i * dx, y0 + j * dy)
  const out: number[] = []

  const cell = (x: number, y: number, w: number, h: number, a: number, b: number, c: number, d: number) => {
    // Corners: a bottom-left, b bottom-right, c top-right, d top-left.
    const id = (a > 0 ? 1 : 0) | (b > 0 ? 2 : 0) | (c > 0 ? 4 : 0) | (d > 0 ? 8 : 0)
    if (id === 0 || id === 15 || ![a, b, c, d].every(Number.isFinite)) return
    const bottom = (): [number, number] => [x + w * zero((t) => F(x + w * t, y), a, b), y]
    const right = (): [number, number] => [x + w, y + h * zero((t) => F(x + w, y + h * t), b, c)]
    const top = (): [number, number] => [x + w * zero((t) => F(x + w * t, y + h), d, c), y + h]
    const left = (): [number, number] => [x, y + h * zero((t) => F(x, y + h * t), a, d)]
    const line = (p: [number, number], q: [number, number]) => { out.push(p[0], p[1], q[0], q[1]) }
    switch (id) {
      case 1: case 14: line(left(), bottom()); break
      case 2: case 13: line(bottom(), right()); break
      case 4: case 11: line(right(), top()); break
      case 8: case 7: line(top(), left()); break
      case 3: case 12: line(left(), right()); break
      case 6: case 9: line(bottom(), top()); break
      default: {
        const mid = F(x + w / 2, y + h / 2) > 0
        if ((id === 5) === mid) { line(left(), top()); line(bottom(), right()) } else { line(left(), bottom()); line(right(), top()) }
      }
    }
  }

  /** Whether F really passes through zero between two points of opposite sign, rather than leaping over it. */
  const crosses = (px: number, py: number, a: number, qx: number, qy: number, b: number): boolean => {
    const first = Math.abs(a - b)
    // Nearly always a plain slope, which one look off the middle confirms.
    if (Math.abs(F(px + (qx - px) * 0.382, py + (qy - py) * 0.382) - a - (b - a) * 0.382) < 0.2 * first) return true
    for (let i = 0; i < 4; i++) {
      const [mx, my] = [(px + qx) / 2, (py + qy) / 2]
      const m = F(mx, my)
      if (!Number.isFinite(m)) return false
      if (m > 0 === a > 0) { px = mx; py = my; a = m } else { qx = mx; qy = my; b = m }
    }
    return Math.abs(a - b) < first * 0.6
  }
  /** Where F only touches zero between two points of equal sign, as on (x − y)² = 0. */
  const touch = (px: number, py: number, a: number, qx: number, qy: number, b: number): [number, number] | null => {
    const at = (t: number) => Math.abs(F(px + (qx - px) * t, py + (qy - py) * t))
    const [u, m, v] = [Math.abs(a), at(0.5), Math.abs(b)]
    // The middle one of the three, so a pole at one end does not make everything else look small.
    const top = u + m + v - Math.max(u, m, v) - Math.min(u, m, v)
    // A parabola through three points says cheaply whether the lowest value could be zero.
    const [c2, c1] = [2 * (u + v - 2 * m), 4 * m - 3 * u - v]
    const t0 = -c1 / (2 * c2)
    const kink = u + v > 0 ? u / (u + v) : 0.5
    const near = (t: number) => t >= 0 && t <= 1 && at(t) < top * 0.02
    // The three values rule most edges out before F is asked again: the parabola stays clear of zero, and they do not fit a V.
    const dips = u + (c1 * t0) / 2 < 0.1 * top
    const vee = Math.abs(m - Math.abs(u - v) / 2) < 0.2 * Math.max(u, v)
    if (!(dips && near(t0)) && !(vee && near(kink))) return null
    const t = minimize(at, 0, 1)
    return at(t) <= 1e-9 * top ? [px + (qx - px) * t, py + (qy - py) * t] : null
  }

  /** To touch zero F has to bend; on a plain slope next to a curve the corners average to the middle. */
  const flat = (a: number, b: number, c: number, d: number, mid: number) => Math.abs(a + b + c + d - 4 * mid) < 0.16 * (Math.max(a, b, c, d) - Math.min(a, b, c, d))

  const sub = new Float64Array((refine + 1) ** 2)
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * (nx + 1) + i
      const [a, b, c, d] = [grid[k], grid[k + 1], grid[k + nx + 2], grid[k + nx + 1]]
      const pos = +(a > 0) + +(b > 0) + +(c > 0) + +(d > 0)
      const nan = Number.isNaN(a) || Number.isNaN(b) || Number.isNaN(c) || Number.isNaN(d)
      if (!nan && (pos === 0 || pos === 4)) {
        // Tangential contact, e.g. (x²+y²−1)² = 0, never changes sign; look closer near zero only.
        const m = Math.min(Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(d))
        const spread = Math.max(Math.abs(a - c), Math.abs(b - d))
        const around = [k - 1, k + 2, k - nx - 1, k + 2 * (nx + 1)].map((q) => Math.abs(grid[Math.min(Math.max(q, 0), grid.length - 1)]))
        if (m > spread * 0.5 && (m > 0.3 * Math.max(...around) || flat(a, b, c, d, F(x0 + (i + 0.5) * dx, y0 + (j + 0.5) * dy)))) continue
      }
      const [x, y] = [x0 + i * dx, y0 + j * dy]
      const [w, h] = [dx / refine, dy / refine]
      for (let q = 0; q <= refine; q++) for (let p = 0; p <= refine; p++) sub[q * (refine + 1) + p] = F(x + p * w, y + q * h)
      // Nothing but one sign up close as well: the curve can only touch zero here.
      const still = !nan && sub.every((s) => s > 0 === sub[0] > 0)
      if (still) {
        // A line touching zero in here passes close to some of the samples, so not all of them are of one size.
        let [low, high] = [Infinity, 0]
        for (const s of sub) { low = Math.min(low, Math.abs(s)); high = Math.max(high, Math.abs(s)) }
        if (low > 0.4 * high || flat(a, b, c, d, sub[(sub.length - 1) / 2])) continue
      }
      for (let q = 0; q < refine; q++) {
        for (let p = 0; p < refine; p++) {
          const s = q * (refine + 1) + p
          const [cx, cy] = [x + p * w, y + q * h]
          const v = [sub[s], sub[s + 1], sub[s + refine + 2], sub[s + refine + 1]]
          const up = +(v[0] > 0) + +(v[1] > 0) + +(v[2] > 0) + +(v[3] > 0)
          if (!nan && !still && (up === 0 || up === 4)) continue
          for (let i = 0; i < 4; i++) {
            // Undefined exactly on a grid line, as 1/x is on the y axis, says nothing about the cell beside it.
            if (!Number.isNaN(v[i])) continue
            const [right, top] = [i === 1 || i === 2, i > 1]
            v[i] = F(cx + w * (right ? 0.999 : 0.001), cy + h * (top ? 0.999 : 0.001))
          }
          if (still) {
            const at: [number, number, number][] = [[cx, cy, v[0]], [cx + w, cy, v[1]], [cx + w, cy + h, v[2]], [cx, cy + h, v[3]]]
            const hits = at.map((c, k) => touch(...c, ...at[(k + 1) % 4])).filter((c) => c !== null)
            for (let k = 1; k < hits.length; k++) out.push(...hits[k - 1], ...hits[k])
            continue
          }
          // A pole or a jump changes sign as well, but no curve runs along it.
          const k = [0, 1, 2, 3].find((i) => v[i] > 0 !== v[(i + 1) % 4] > 0)
          if (k === undefined) continue
          const corner = (i: number): [number, number, number] => [cx + (i === 1 || i === 2 ? w : 0), cy + (i > 1 ? h : 0), v[i]]
          if (crosses(...corner(k), ...corner((k + 1) % 4))) cell(cx, cy, w, h, v[0], v[1], v[2], v[3])
        }
      }
    }
  }
  return Float64Array.from(out)
}
