import type { Scope } from '@/engine/compile'
import type { Env } from '@/engine/evaluate'
import type { Feature } from '@/engine/graph/features'
import { handlesFor, type Handle } from '@/engine/graph/handles'
import { bounds, trace, type Layer, type Palette, type Scene, type Shape, type Viewport } from '@/engine/graph/render'
import { binomPdf, normalPdf } from '@/engine/numeric'
import { useGraph, type GraphItem } from '@/store/graph'
import { currentEnv, numText, useVars } from '@/store/variables'
import { asFunction, crossingsOf, featuresOf, liveScope, plotOf, slopeOf } from './live'

/** Something on the canvas the pointer can take hold of. */
export interface Grip { id: string; x: number; y: number; role: Handle['role'] | 'tangent' | 'bound'; drag: (x: number, y: number) => void }
export interface Target { item: GraphItem | null; layer: number; label: string }
export interface Built { scene: Scene; shapes: Shape[]; grips: Grip[]; features: (Feature & { color: string })[]; targets: Target[] }

export function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement)
  const v = (n: string) => css.getPropertyValue(n).trim()
  return { paper: v('--paper'), ink: v('--ink'), muted: v('--ink-2'), rule: v('--rule'), rule2: v('--rule-2'), axis: v('--axis'), accent: v('--accent'), curves: Array.from({ length: 8 }, (_, i) => v(`--c${i}`)) }
}

/** Rounds a dragged coordinate to what the current zoom can show, so equations stay readable. */
export function roundTo(unitsPerPixel: number): (v: number) => number {
  const step = 10 ** Math.floor(Math.log10(unitsPerPixel * 9))
  return (v) => Number((Math.round(v / step) * step).toPrecision(10))
}

/** Assembles everything on screen from the stores. Pure apart from its caches. */
export function buildScene(env: Env, view: Viewport, palette: Palette, fast: boolean): Built {
  const g = useGraph.getState()
  const { x0, x1 } = bounds(view)
  const scene: Scene = { view, palette, angle: env.angle, grid: g.grid, piTicks: g.piTicks, fast, layers: [], areas: [], guides: [], lines: [], dots: [] }
  const out: Built = { scene, shapes: [], grips: [], features: [], targets: [] }
  const push = (l: Layer, t: Omit<Target, 'layer'>) => { scene.layers.push(l); out.targets.push({ ...t, layer: scene.layers.length - 1 }) }
  const round = roundTo(view.ux)
  const roundY = roundTo(view.uy)

  if (g.stats.mode !== 'off') { stats(out, round); return finish(out) }

  const shown = g.items.filter((i) => i.visible && i.src.trim())
  const plots = new Map(shown.map((i) => [i.id, plotOf(i.src, env)]))
  for (const item of shown) {
    const plot = plots.get(item.id)
    if (!plot?.curve) continue
    const color = palette.curves[item.color % palette.curves.length]
    const selected = item.id === g.selected
    push({ curve: plot.curve, color, width: selected ? 3 : 2.25 }, { item, label: item.src })
    const c = asFunction(plot)

    if (c && item.derivative) {
      const d = slopeOf(c, env.angle)
      push({ curve: { ...c, f: d.f }, color, width: 1.75, dash: [8, 6] }, { item, label: "f'" })
    }
    if (c && item.integral) {
      const [a, b] = item.integral
      scene.areas.push({ top: c.f, bottom: () => 0, a, b, color })
      if (selected) for (const [k, x] of [a, b].entries()) {
        out.grips.push({ id: `${item.id}-i${k}`, x, y: 0, role: 'bound', drag: (nx) => g.update(item.id, { integral: k ? [a, round(nx)] : [round(nx), b] }, true) })
      }
    }
    const other = item.between ? asFunction(plots.get(item.between.id)) : null
    if (c && item.between && other) {
      const { a, b } = item.between
      scene.areas.push({ top: c.f, bottom: other.f, a, b, color })
      if (selected) for (const [k, x] of [a, b].entries()) {
        out.grips.push({ id: `${item.id}-b${k}`, x, y: 0, role: 'bound', drag: (nx) => g.update(item.id, { between: { ...item.between!, [k ? 'b' : 'a']: round(nx) } }, true) })
      }
    }
    if (c && item.tangent !== null) {
      const [y, m] = [c.f(item.tangent), slopeOf(c, env.angle).f(item.tangent)]
      if (Number.isFinite(y) && Number.isFinite(m)) scene.lines.push({ m, b: y - m * item.tangent, color: palette.ink })
      if (Number.isFinite(y)) out.grips.push({ id: `${item.id}-t`, x: item.tangent, y, role: 'tangent', drag: (nx) => { const at = round(nx); if (Number.isFinite(c.f(at))) g.update(item.id, { tangent: at }, true) } })
    }

    if (selected && plot.node) {
      for (const h of handlesFor(item.src, plot.node, movable(), env.angle)) {
        out.grips.push({
          id: `${item.id}-${h.id}`, x: h.x, y: h.y, role: h.role,
          drag: (nx, ny) => {
            const e = h.drag(nx, ny, h.role === 'radius' ? round : roundY, round)
            if (e.vars) {
              const vars = useVars.getState()
              for (const [name, v] of Object.entries(e.vars)) if (Number.isFinite(v)) { g.keepVar(name); vars.setVar(name, numText(v)) }
            }
            if (e.src !== undefined && !/NaN|Infinity/.test(e.src)) g.update(item.id, { src: e.src }, true)
          },
        })
      }
    }
    if (selected && c && g.features) {
      const f = featuresOf(item, c, env.angle, x0, x1)
      out.features.push(...f.points.map((p) => ({ ...p, color })))
      for (const x of f.vertical) scene.guides.push({ x, color })
      for (const y of f.horizontal) scene.guides.push({ m: 0, b: y, color })
      for (const o of f.oblique) scene.guides.push({ ...o, color })
    }
    if (c && g.features) {
      for (const o of shown) {
        const oc = o.id === item.id ? null : asFunction(plots.get(o.id))
        // Each pair once; with a curve selected, only the pairs it belongs to.
        if (!oc || (g.selected && shown.some((i) => i.id === g.selected) ? !selected : o.id < item.id)) continue
        out.features.push(...crossingsOf(item, c.f, o, oc.f, env.angle, x0, x1).map((p) => ({ ...p, color: palette.ink })))
      }
    }
  }
  return finish(out)
}

/** Variables a handle may set. One defined through others, such as h = 2k, would lose its formula. */
function movable(): Scope {
  const { results } = currentEnv()
  const out: Scope = Object.create(null)
  for (const [k, v] of Object.entries(liveScope())) if (!results.get(k)?.deps.length) out[k] = v
  return out
}

function finish(b: Built): Built {
  const { scene } = b
  b.shapes = scene.layers.map((l) => trace(l.curve, scene.view, scene.angle, scene.fast))
  for (const f of b.features) scene.dots.push({ x: f.x, y: f.y, color: f.color, shape: f.kind === 'hole' ? 'ring' : 'dot' })
  for (const g of b.grips) scene.dots.push({ x: g.x, y: g.y, color: g.role === 'tangent' ? scene.palette.ink : scene.palette.accent, shape: 'handle', size: g.role === 'bound' ? 6 : 7 })
  return b
}

function stats(out: Built, round: (v: number) => number): void {
  const { stats: s, setStats } = useGraph.getState()
  const { scene } = out
  const color = scene.palette.curves[0]
  if (s.mode === 'normal') {
    const f = (x: number) => normalPdf(x, s.mu, s.sigma)
    scene.layers.push({ curve: { kind: 'function', axis: 'x', f, body: { type: 'hole', span: { start: 0, end: 0 } }, variable: 'x' }, color, width: 2.75 })
    out.targets.push({ item: null, layer: 0, label: 'N(μ, σ²)' })
    scene.areas.push({ top: f, bottom: () => 0, a: Math.max(s.lo, s.mu - 40 * s.sigma), b: Math.min(s.hi, s.mu + 40 * s.sigma), color })
    scene.guides.push({ x: s.mu, color: scene.palette.muted })
    out.grips.push(
      { id: 'lo', x: s.lo, y: 0, role: 'bound', drag: (x) => setStats({ lo: Math.min(round(x), s.hi) }) },
      { id: 'hi', x: s.hi, y: 0, role: 'bound', drag: (x) => setStats({ hi: Math.max(round(x), s.lo) }) },
    )
    return
  }
  const items = Array.from({ length: s.n + 1 }, (_, k) => ({ x: k, y: binomPdf(s.n, s.p, k), on: k >= s.kLo && k <= s.kHi }))
  scene.bars = { items, color }
  if (s.n <= 14) scene.labels = items.filter((i) => i.y > 0.0005).map((i) => ({ x: i.x, y: i.y, text: i.y.toFixed(3).replace(/^0/, ''), color: scene.palette.ink }))
}
