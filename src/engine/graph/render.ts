import type { AngleMode } from '../exact'
import type { Fn1 } from '../numeric'
import type { Curve } from './classify'
import { contour, type Segments } from './contour'
import type { Painter } from './paint'
import { polarTurns, sampleFunction, samplePath, type Polyline } from './sample'
import { angleTicks, decimalTicks } from './ticks'

export interface Viewport { cx: number; cy: number; ux: number; uy: number; w: number; h: number }
export interface Palette { paper: string; ink: string; muted: string; rule: string; rule2: string; axis: string; accent: string; curves: string[] }

export interface Layer { curve: Curve; color: string; width: number; dash?: number[] }
export interface Area { top: Fn1; bottom: Fn1; a: number; b: number; color: string }
export interface Dot { x: number; y: number; color: string; shape: 'dot' | 'ring' | 'handle'; size?: number }
export interface Bar { x: number; y: number; on: boolean }

export interface Scene {
  view: Viewport
  palette: Palette
  angle: AngleMode
  grid: boolean
  piTicks: boolean
  transparent?: boolean
  /** Cheaper sampling while something is moving. */
  fast?: boolean
  layers: Layer[]
  areas: Area[]
  /** Dashed guide lines: x = c, y = c or y = mx + b. */
  guides: { x?: number; m?: number; b?: number; color: string }[]
  lines: { m: number; b: number; color: string }[]
  dots: Dot[]
  bars?: { items: Bar[]; color: string }
  labels?: { x: number; y: number; text: string; color: string }[]
}

export const toScreen = (v: Viewport, x: number, y: number): [number, number] => [v.w / 2 + (x - v.cx) / v.ux, v.h / 2 - (y - v.cy) / v.uy]
export const toWorld = (v: Viewport, px: number, py: number): [number, number] => [v.cx + (px - v.w / 2) * v.ux, v.cy - (py - v.h / 2) * v.uy]
export const bounds = (v: Viewport) => ({ x0: v.cx - (v.w / 2) * v.ux, x1: v.cx + (v.w / 2) * v.ux, y0: v.cy - (v.h / 2) * v.uy, y1: v.cy + (v.h / 2) * v.uy })

/** Geometry of a curve for the current view: polylines, loose segments, or single points. */
export interface Shape { lines: Polyline[]; segments: Segments[]; dashed: boolean[]; points: { x: number; y: number }[] }

export function trace(c: Curve, v: Viewport, angle: AngleMode, fast = false): Shape {
  const { x0, x1, y0, y1 } = bounds(v)
  const out: Shape = { lines: [], segments: [], dashed: [], points: [] }
  const turn = angle === 'DEG' ? 360 : angle === 'GRAD' ? 400 : 2 * Math.PI
  const frame = { x0, x1, y0, y1, ux: v.ux, uy: v.uy }
  const gap = fast ? 10 : 5
  // Half the points at twice the distance: a path that runs out ends in about the same place either way.
  const budget = fast ? 20_000 : 40_000
  switch (c.kind) {
    case 'function': {
      const onX = c.axis === 'x'
      const px = onX ? v.w : v.h
      const lines = sampleFunction(c.f, onX ? x0 : y0, onX ? x1 : y1, Math.max(50, Math.round(px * (fast ? 0.75 : 1.5))), (onX ? v.uy : v.ux) * 3)
      out.lines = onX ? lines : lines.map((l) => { const s = l.slice(); for (let i = 0; i < s.length; i += 2) { s[i] = l[i + 1]; s[i + 1] = l[i] } return s })
      break
    }
    case 'polar': {
      const turns = polarTurns(c.f, turn)
      const k = (2 * Math.PI) / turn
      out.lines = samplePath((t) => { const r = c.f(t); return [r * Math.cos(t * k), r * Math.sin(t * k)] }, 0, turn * turns, (fast ? 480 : 960) * turns, frame, gap, budget)
      break
    }
    case 'parametric': {
      const at = (t: number): [number, number] => [c.x(t), c.y(t)]
      const reach = Math.max(2 * turn, 4 * Math.PI)
      // Lines and parabolas keep going, so follow them out until they leave the view.
      const far = Math.max(Math.abs(x0), Math.abs(x1), Math.abs(y0), Math.abs(y1)) * 1.5
      const inside = ([x, y]: [number, number]) => x >= x0 && x <= x1 && y >= y0 && y <= y1
      const end = (s: number) => {
        let t = Math.max(reach, far)
        // Doubling the parameter takes a line twice as far; a closed curve just goes round again.
        const size = (k: number) => Math.hypot(...at(s * t * k))
        for (let i = 0; i < 20 && inside(at(s * t)) && size(2) > 1.5 * size(1) && size(4) > 1.5 * size(2); i++) t *= 2
        return s * t
      }
      const [a, b] = [end(-1), end(1)]
      out.lines = samplePath(at, -reach, reach, fast ? 1600 : 4800, frame, gap, budget)
      if (b > reach) out.lines.push(...samplePath(at, reach, b, 1200, frame, gap, budget, false))
      if (a < -reach) out.lines.push(...samplePath(at, -reach, a, 1200, frame, gap, budget, false))
      break
    }
    case 'points': out.points = c.points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y)); break
    case 'implicit': out.segments = [level(c.F, v, fast)]; out.dashed = [false]; break
    case 'region': out.segments = c.edges.map((e, i) => within(level(e.F, v, fast), c.edges.filter((_, k) => k !== i))); out.dashed = c.edges.map((e) => e.strict); break
  }
  return out
}

/** In 0 < y < x the line y = x only borders the region where y > 0, so the rest of it is not drawn. */
const within = (s: Segments, others: { F: (x: number, y: number) => number }[]): Segments =>
  others.length ? s.filter((_, i) => { const k = i - (i % 4); const [x, y] = [(s[k] + s[k + 2]) / 2, (s[k + 1] + s[k + 3]) / 2]; return others.every(({ F }) => F(x, y) <= 0) }) : s

const level = (F: (x: number, y: number) => number, v: Viewport, fast: boolean): Segments => {
  const { x0, x1, y0, y1 } = bounds(v)
  const cell = fast ? 14 : 9
  return contour(F, x0, x1, y0, y1, Math.ceil(v.w / cell), Math.ceil(v.h / cell), 4)
}

/** Cells of the plane where every edge function is ≤ 0, with border cells cut along the edge. */
function fillRegion(g: Painter, c: Extract<Curve, { kind: 'region' }>, v: Viewport, fast: boolean): void {
  const s = fast ? 14 : 8
  const [nx, ny] = [Math.ceil(v.w / s), Math.ceil(v.h / s)]
  const grids = c.edges.map(({ F }) => {
    const a = new Float64Array((nx + 1) * (ny + 1))
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const [x, y] = toWorld(v, i * s, j * s); a[j * (nx + 1) + i] = F(x, y) }
    return a
  })
  g.beginPath()
  for (let j = 0; j < ny; j++) {
    let run = -1
    const end = (i: number) => { if (run >= 0) { g.rect(run * s, j * s, (i - run) * s, s); run = -1 } }
    for (let i = 0; i < nx; i++) {
      const at = [j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i]
      if (grids.every((a) => at.every((k) => a[k] <= 0))) { if (run < 0) run = i; continue }
      end(i)
      if (grids.some((a) => at.every((k) => !(a[k] <= 0)))) continue
      let poly: [number, number][] = [[i * s, j * s], [(i + 1) * s, j * s], [(i + 1) * s, (j + 1) * s], [i * s, (j + 1) * s]]
      for (const { F } of c.edges) {
        const val = poly.map(([px, py]) => F(...toWorld(v, px, py)))
        const next: [number, number][] = []
        poly.forEach((p, k) => {
          const m = (k + 1) % poly.length
          const [a, b] = [val[k], val[m]]
          if (a <= 0) next.push(p)
          if (a <= 0 !== b <= 0 && Number.isFinite(a) && Number.isFinite(b)) { const t = a / (a - b); next.push([p[0] + (poly[m][0] - p[0]) * t, p[1] + (poly[m][1] - p[1]) * t]) }
        })
        poly = next
        if (!poly.length) break
      }
      poly.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)))
      if (poly.length) g.closePath()
    }
    end(nx)
  }
  g.fill()
}

const FONT = "12px 'IBM Plex Mono', monospace"

export function drawScene(g: Painter, s: Scene, shapes: Shape[]): void {
  const { view: v, palette: p } = s
  const { x0, x1, y0, y1 } = bounds(v)
  g.lineJoin = 'round'
  g.lineCap = 'round'
  g.setLineDash([])
  g.globalAlpha = 1
  if (!s.transparent) { g.fillStyle = p.paper; g.fillRect(0, 0, v.w, v.h) }

  const tx = s.piTicks ? angleTicks(v.ux, s.angle) : decimalTicks(v.ux)
  const ty = decimalTicks(v.uy, 64)
  if (s.grid) {
    grid(g, v, tx.minor, ty.minor, p.rule)
    grid(g, v, tx.major, ty.major, p.rule2)
  }

  for (const [i, l] of s.layers.entries()) {
    if (l.curve.kind !== 'region') continue
    g.fillStyle = s.layers[i].color
    g.globalAlpha = 0.16
    fillRegion(g, l.curve, v, s.fast ?? false)
    g.globalAlpha = 1
  }
  for (const a of s.areas) area(g, a, v)
  if (s.bars) bars(g, s.bars, v)

  axes(g, v, p.axis)

  g.lineWidth = 1.25
  g.setLineDash([6, 5])
  for (const q of s.guides) {
    g.strokeStyle = q.color
    g.globalAlpha = 0.75
    g.beginPath()
    if (q.x !== undefined) { const [px] = toScreen(v, q.x, 0); g.moveTo(px, 0); g.lineTo(px, v.h) } else straight(g, v, q.m ?? 0, q.b ?? 0, x0, x1)
    g.stroke()
  }
  g.globalAlpha = 1
  g.setLineDash([])

  s.layers.forEach((l, i) => stroke(g, l, shapes[i], v))
  for (const q of s.lines) {
    g.strokeStyle = q.color
    g.lineWidth = 1.75
    g.beginPath()
    straight(g, v, q.m, q.b, x0, x1)
    g.stroke()
  }

  labels(g, s, tx, ty, { x0, x1, y0, y1 })
  for (const d of s.dots) dot(g, d, v, p.paper)
  g.font = FONT
  for (const l of s.labels ?? []) {
    const [x, y] = toScreen(v, l.x, l.y)
    g.textAlign = 'center'
    g.textBaseline = 'bottom'
    halo(g, l.text, x, y, l.color, p.paper)
  }
}

/** Multiples of `step` in view. Counted rather than stepped to: past 2⁵³, k++ no longer moves. */
function steps(from: number, to: number, step: number): number[] {
  const first = Math.ceil(from / step)
  const count = Math.floor(to / step) - first + 1
  return count > 0 && count < 5000 && Number.isSafeInteger(first) ? Array.from({ length: count }, (_, i) => first + i) : []
}

function grid(g: Painter, v: Viewport, sx: number, sy: number, color: string): void {
  const { x0, x1, y0, y1 } = bounds(v)
  g.strokeStyle = color
  g.lineWidth = 1
  g.beginPath()
  // Half-pixel offsets keep hairlines crisp.
  for (const k of steps(x0, x1, sx)) { const px = Math.round(toScreen(v, k * sx, 0)[0]) + 0.5; g.moveTo(px, 0); g.lineTo(px, v.h) }
  for (const k of steps(y0, y1, sy)) { const py = Math.round(toScreen(v, 0, k * sy)[1]) + 0.5; g.moveTo(0, py); g.lineTo(v.w, py) }
  g.stroke()
}

function axes(g: Painter, v: Viewport, color: string): void {
  const [ox, oy] = toScreen(v, 0, 0).map((n) => Math.round(n) + 0.5)
  g.strokeStyle = color
  g.fillStyle = color
  g.lineWidth = 1.5
  g.beginPath()
  if (ox >= 0 && ox <= v.w) { g.moveTo(ox, v.h); g.lineTo(ox, 2) }
  if (oy >= 0 && oy <= v.h) { g.moveTo(0, oy); g.lineTo(v.w - 2, oy) }
  g.stroke()
  g.beginPath()
  if (ox >= 0 && ox <= v.w) { g.moveTo(ox, 0); g.lineTo(ox - 4.5, 9); g.lineTo(ox + 4.5, 9); g.closePath() }
  if (oy >= 0 && oy <= v.h) { g.moveTo(v.w, oy); g.lineTo(v.w - 9, oy - 4.5); g.lineTo(v.w - 9, oy + 4.5); g.closePath() }
  g.fill()
}

function halo(g: Painter, text: string, x: number, y: number, color: string, paper: string): void {
  // A canvas takes its direction from the page; in Hebrew that would put the minus after the number.
  g.direction = 'ltr'
  g.strokeStyle = paper
  g.lineWidth = 4
  g.globalAlpha = 0.9
  g.strokeText(text, x, y)
  g.globalAlpha = 1
  g.fillStyle = color
  g.fillText(text, x, y)
}

function labels(g: Painter, s: Scene, tx: ReturnType<typeof decimalTicks>, ty: ReturnType<typeof decimalTicks>, b: ReturnType<typeof bounds>): void {
  const { view: v, palette: p } = s
  const [ox, oy] = toScreen(v, 0, 0)
  g.font = FONT
  g.textAlign = 'center'
  // Numbers follow the axes, and stick to the edge once an axis scrolls out of view.
  const ly = Math.min(Math.max(oy + 6, 4), v.h - 18)
  g.textBaseline = 'top'
  for (const k of steps(b.x0, b.x1, tx.major)) {
    const [px] = toScreen(v, k * tx.major, 0)
    if (k && px > 14 && px < v.w - 16) halo(g, tx.label(k * tx.major), px, ly, p.muted, p.paper)
  }
  const left = ox < 40
  const lx = Math.min(Math.max(ox - 7, 6), v.w - 7)
  g.textAlign = left && ox < 13 ? 'left' : 'right'
  g.textBaseline = 'middle'
  for (const k of steps(b.y0, b.y1, ty.major)) {
    const [, py] = toScreen(v, 0, k * ty.major)
    if (k && py > 12 && py < v.h - 10) halo(g, ty.label(k * ty.major), lx, py, p.muted, p.paper)
  }
  if (ox > 14 && ox < v.w && oy > 0 && oy < v.h - 14) { g.textBaseline = 'top'; g.textAlign = 'right'; halo(g, '0', ox - 6, oy + 5, p.muted, p.paper) }
}

const straight = (g: Painter, v: Viewport, m: number, b: number, x0: number, x1: number): void => {
  // A steep line is cut at the top and bottom too, since a canvas garbles huge coordinates.
  const { y0, y1 } = bounds(v)
  const h = y1 - y0
  const beyond = (y: number) => (y < y0 - h ? -1 : y > y1 + h ? 1 : 0)
  const end = (x: number): [number, number] => {
    const y = m * x + b
    const side = beyond(y)
    const lim = side < 0 ? y0 - h : y1 + h
    return side ? toScreen(v, (lim - b) / m, lim) : toScreen(v, x, y)
  }
  // Entirely above or below. Equal heights alone say nothing: a level tangent has them too.
  const side = beyond(m * x0 + b)
  if (side && side === beyond(m * x1 + b)) return
  g.moveTo(...end(x0))
  g.lineTo(...end(x1))
}

function stroke(g: Painter, l: Layer, s: Shape, v: Viewport): void {
  g.strokeStyle = l.color
  g.lineWidth = l.width
  g.setLineDash(l.dash ?? [])
  // Canvas mishandles astronomically large coordinates near poles, so clamp just outside the view.
  const cap = (py: number) => Math.min(Math.max(py, -v.h * 3), v.h * 4)
  const capX = (px: number) => Math.min(Math.max(px, -v.w * 3), v.w * 4)
  g.beginPath()
  for (const line of s.lines) {
    for (let i = 0; i < line.length; i += 2) {
      const [px, py] = toScreen(v, line[i], line[i + 1])
      if (i) g.lineTo(capX(px), cap(py)); else g.moveTo(capX(px), cap(py))
    }
  }
  if (s.lines.length) g.stroke()
  s.segments.forEach((seg, k) => {
    g.setLineDash(s.dashed[k] ? [7, 6] : (l.dash ?? []))
    g.beginPath()
    const joined = s.dashed[k] ? join(seg) : null
    if (joined) for (const line of joined) line.forEach((q, i) => (i ? g.lineTo(...toScreen(v, q[0], q[1])) : g.moveTo(...toScreen(v, q[0], q[1]))))
    else for (let i = 0; i < seg.length; i += 4) { g.moveTo(...toScreen(v, seg[i], seg[i + 1])); g.lineTo(...toScreen(v, seg[i + 2], seg[i + 3])) }
    g.stroke()
  })
  g.setLineDash([])
  if (s.points.length) {
    g.fillStyle = l.color
    g.beginPath()
    for (const q of s.points) { const [px, py] = toScreen(v, q.x, q.y); g.moveTo(px + 5, py); g.arc(px, py, 5, 0, 2 * Math.PI) }
    g.fill()
  }
}

/** Chains loose segments end to end, so a dash pattern runs along the curve instead of restarting. */
export function join(seg: Segments): [number, number][][] {
  const key = (x: number, y: number) => `${x.toPrecision(9)},${y.toPrecision(9)}`
  const ends = new Map<string, number[]>()
  const n = seg.length / 4
  const push = (k: string, i: number) => { const a = ends.get(k); if (a) a.push(i); else ends.set(k, [i]) }
  for (let i = 0; i < n; i++) { push(key(seg[i * 4], seg[i * 4 + 1]), i); push(key(seg[i * 4 + 2], seg[i * 4 + 3]), i) }
  const used = new Uint8Array(n)
  const extend = (line: [number, number][]) => {
    for (;;) {
      const [x, y] = line[line.length - 1]
      const k = key(x, y)
      const i = ends.get(k)?.find((q) => !used[q])
      if (i === undefined) return
      used[i] = 1
      line.push(key(seg[i * 4], seg[i * 4 + 1]) === k ? [seg[i * 4 + 2], seg[i * 4 + 3]] : [seg[i * 4], seg[i * 4 + 1]])
    }
  }
  const out: [number, number][][] = []
  for (let i = 0; i < n; i++) {
    if (used[i]) continue
    used[i] = 1
    const line: [number, number][] = [[seg[i * 4], seg[i * 4 + 1]], [seg[i * 4 + 2], seg[i * 4 + 3]]]
    extend(line)
    line.reverse()
    extend(line)
    out.push(line)
  }
  return out
}

function area(g: Painter, a: Area, v: Viewport): void {
  const [lo, hi] = [Math.min(a.a, a.b), Math.max(a.a, a.b)]
  const { x0, x1 } = bounds(v)
  const [l, r] = [Math.max(lo, x0), Math.min(hi, x1)]
  const cap = (py: number) => Math.min(Math.max(py, -v.h), v.h * 2)
  if (r > l) {
    const n = Math.max(2, Math.ceil((r - l) / v.ux / 2))
    g.fillStyle = a.color
    g.globalAlpha = 0.22
    let run: [number, number, number][] = []
    const flush = () => {
      if (run.length > 1) {
        g.beginPath()
        run.forEach(([x, t], i) => (i ? g.lineTo(x, t) : g.moveTo(x, t)))
        for (let i = run.length - 1; i >= 0; i--) g.lineTo(run[i][0], run[i][2])
        g.closePath()
        g.fill()
      }
      run = []
    }
    for (let i = 0; i <= n; i++) {
      const x = l + ((r - l) * i) / n
      const [t, b] = [a.top(x), a.bottom(x)]
      if (!Number.isFinite(t) || !Number.isFinite(b)) { flush(); continue }
      run.push([toScreen(v, x, 0)[0], cap(toScreen(v, 0, t)[1]), cap(toScreen(v, 0, b)[1])])
    }
    flush()
    g.globalAlpha = 1
  }
  g.strokeStyle = a.color
  g.lineWidth = 1.25
  g.setLineDash([3, 4])
  g.beginPath()
  for (const x of [a.a, a.b]) {
    const [t, b] = [a.top(x), a.bottom(x)]
    if (!Number.isFinite(t) || !Number.isFinite(b)) continue
    const [px, p1] = toScreen(v, x, t)
    g.moveTo(px, cap(p1))
    g.lineTo(px, cap(toScreen(v, x, b)[1]))
  }
  g.stroke()
  g.setLineDash([])
}

function bars(g: Painter, b: NonNullable<Scene['bars']>, v: Viewport): void {
  const half = Math.max(0.5, Math.min(0.5 / v.ux - 1, 28) * 0.86)
  g.fillStyle = b.color
  g.strokeStyle = b.color
  g.lineWidth = 1
  for (const on of [false, true]) {
    g.globalAlpha = on ? 0.85 : 0.28
    g.beginPath()
    for (const q of b.items) {
      if (q.on !== on) continue
      const [px, py] = toScreen(v, q.x, q.y)
      const [, base] = toScreen(v, q.x, 0)
      g.rect(px - half, py, half * 2, base - py)
    }
    g.fill()
  }
  g.globalAlpha = 1
}

function dot(g: Painter, d: Dot, v: Viewport, paper: string): void {
  const [x, y] = toScreen(v, d.x, d.y)
  if (x < -20 || y < -20 || x > v.w + 20 || y > v.h + 20) return
  const r = d.size ?? (d.shape === 'handle' ? 7 : 4)
  if (d.shape === 'handle') {
    g.fillStyle = d.color
    g.globalAlpha = 0.2
    g.beginPath(); g.arc(x, y, r + 6, 0, 2 * Math.PI); g.fill()
    g.globalAlpha = 1
  }
  g.beginPath()
  g.arc(x, y, r, 0, 2 * Math.PI)
  g.fillStyle = d.shape === 'dot' ? d.color : paper
  g.fill()
  g.strokeStyle = d.shape === 'dot' ? paper : d.color
  g.lineWidth = d.shape === 'dot' ? 1.5 : 2.5
  g.stroke()
}
