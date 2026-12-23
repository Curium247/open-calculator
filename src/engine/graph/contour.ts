type F2 = (x: number, y: number) => number
export type Segments = Float64Array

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
    const bottom = (): [number, number] => [x + (w * a) / (a - b), y]
    const right = (): [number, number] => [x + w, y + (h * b) / (b - c)]
    const top = (): [number, number] => [x + (w * d) / (d - c), y + h]
    const left = (): [number, number] => [x, y + (h * a) / (a - d)]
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
        if (m > spread * 0.5) continue
      }
      const [x, y] = [x0 + i * dx, y0 + j * dy]
      const [w, h] = [dx / refine, dy / refine]
      for (let q = 0; q <= refine; q++) for (let p = 0; p <= refine; p++) sub[q * (refine + 1) + p] = F(x + p * w, y + q * h)
      for (let q = 0; q < refine; q++) {
        for (let p = 0; p < refine; p++) {
          const s = q * (refine + 1) + p
          const v = [sub[s], sub[s + 1], sub[s + refine + 2], sub[s + refine + 1]]
          // A pole changes sign through infinity; the true curve stays small.
          const big = Math.max(...v.map(Math.abs))
          if (big > 1e3 && Math.min(...v.map(Math.abs)) > big / 50) continue
          cell(x + p * w, y + q * h, w, h, v[0], v[1], v[2], v[3])
        }
      }
    }
  }
  return Float64Array.from(out)
}
