import { BoxSelect, Download, House, Link2, Settings2, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { formatForScale } from '@/engine/format'
import { drawScene, toScreen, toWorld, type Viewport } from '@/engine/graph/render'
import type { FeatureKind } from '@/engine/graph/features'
import { useT } from '@/i18n'
import { shareGraph } from '@/lib/actions'
import { useGraph } from '@/store/graph'
import { useSettings } from '@/store/settings'
import { useUi } from '@/store/ui'
import { currentEnv, useVars } from '@/store/variables'
import { Menu } from '../common/Menu'
import { NATIVE } from '@/lib/platform'
import { exportGraph, shareImage } from './exportGraph'
import { buildScene, readPalette, type Built, type Grip } from './scene'

interface Hover { x: number; y: number; px: number; py: number; color: string; kind: FeatureKind | null; role: Grip['role'] | null; label: string }
interface Drag { mode: 'pan' | 'grip' | 'box' | 'pinch'; grip?: string; x: number; y: number; moved: boolean; dist?: number }

const SNAP = 11
const REACH = 26

/** Owns the canvas element: draws on demand, never per React render, so panning and sliders stay at full frame rate. */
export function GraphCanvas({ className = '' }: { className?: string }) {
  const t = useT()
  const host = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const built = useRef<Built | null>(null)
  const dragging = useRef<Drag | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const schedule = useRef<(fast?: boolean) => void>(() => {})
  const hovered = useRef<Hover | null>(null)
  const [hover, setHover] = useState<Hover | null>(null)
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [boxMode, setBoxMode] = useState(false)
  const [clear, setClear] = useState(false)
  const [cursor, setCursor] = useState('grab')
  const { lockAspect, piTicks, grid, features, setOption, zoom } = useGraph()

  const viewport = (): Viewport => { const { view, size } = useGraph.getState(); return { ...view, ...size } }

  useEffect(() => {
    const [el, cv] = [host.current, canvas.current]
    if (!el || !cv) return
    let frame = 0
    let settle: ReturnType<typeof setTimeout> | undefined
    let palette = readPalette()

    const draw = (fast: boolean) => {
      frame = 0
      const v = viewport()
      if (!v.w || !v.h) return
      const dpr = window.devicePixelRatio || 1
      const [w, h] = [Math.round(v.w * dpr), Math.round(v.h * dpr)]
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h }
      const g = cv.getContext('2d')
      if (!g) return
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      const b = buildScene(currentEnv().env, v, palette, fast)
      built.current = b
      const m = hovered.current
      if (m && !m.role) b.scene.dots.push({ x: m.x, y: m.y, color: m.color, shape: 'dot', size: 6 })
      drawScene(g, b.scene, b.shapes)
    }
    let wantFast = false
    schedule.current = (fast = false) => {
      wantFast = fast
      frame ||= requestAnimationFrame(() => draw(wantFast))
      clearTimeout(settle)
      if (fast) settle = setTimeout(() => schedule.current(false), 140)
    }

    const size = new ResizeObserver(([e]) => useGraph.getState().setSize(Math.round(e.contentRect.width), Math.round(e.contentRect.height)))
    size.observe(el)
    const stops = [
      useGraph.subscribe((s, p) => { schedule.current(s.view !== p.view || dragging.current !== null) }),
      useVars.subscribe((s, p) => { if (s.defs !== p.defs) schedule.current(true) }),
      useSettings.subscribe((s, p) => { if (s.angle !== p.angle || s.complex !== p.complex) schedule.current() }),
    ]
    // Theme variables land on <html> after React commits, so watch the element itself.
    const theme = new MutationObserver(() => { palette = readPalette(); schedule.current() })
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style'] })
    void document.fonts?.ready.then(() => schedule.current())
    schedule.current()

    // React attaches wheel listeners passively, which cannot stop the page from zooming.
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const [x, y] = toWorld(viewport(), e.clientX - r.left, e.clientY - r.top)
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
      useGraph.getState().zoom(Math.exp(Math.max(-60, Math.min(60, delta)) * (e.ctrlKey ? 0.01 : 0.0028)), { x, y })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(settle)
      size.disconnect()
      theme.disconnect()
      stops.forEach((s) => s())
      el.removeEventListener('wheel', wheel)
      // A stale size would make the next mount skip its pending fit.
      useGraph.setState({ size: { w: 0, h: 0 } })
    }
  }, [])

  const local = (e: { clientX: number; clientY: number }) => {
    const r = host.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const gripAt = (x: number, y: number, slack: number): Grip | null => {
    const v = viewport()
    let best: Grip | null = null
    let near = slack
    for (const g of built.current?.grips ?? []) {
      const [gx, gy] = toScreen(v, g.x, g.y)
      const d = Math.hypot(gx - x, gy - y)
      if (d < near) { near = d; best = g }
    }
    return best
  }

  /** Nearest key point, else the nearest curve point under the pointer. */
  const probe = (x: number, y: number): (Hover & { item: string | null }) | null => {
    const b = built.current
    if (!b) return null
    const v = viewport()
    let hit: (Hover & { item: string | null }) | null = null
    let near = SNAP
    for (const f of b.features) {
      const [px, py] = toScreen(v, f.x, f.y)
      const d = Math.hypot(px - x, py - y)
      if (d < near) { near = d; hit = { x: f.x, y: f.y, px, py, color: f.color, kind: f.kind, role: null, label: '', item: null } }
    }
    if (hit) return hit
    near = REACH
    for (const target of b.targets) {
      const layer = b.scene.layers[target.layer]
      const shape = b.shapes[target.layer]
      const take = (wx: number, wy: number) => {
        const [px, py] = toScreen(v, wx, wy)
        const d = Math.hypot(px - x, py - y)
        if (d < near) { near = d; hit = { x: wx, y: wy, px, py, color: layer.color, kind: null, role: null, label: target.label, item: target.item?.id ?? null } }
      }
      if (layer.curve.kind === 'function' && layer.curve.axis === 'x') {
        // Follow the pointer's x while it is roughly over the curve; on steep parts use the drawn line.
        const wx = toWorld(v, x, 0)[0]
        const wy = layer.curve.f(wx)
        if (Number.isFinite(wy)) {
          take(wx, wy)
          if (Math.abs(toScreen(v, wx, wy)[1] - y) < REACH) continue
        }
      }
      for (const l of shape.lines) for (let i = 0; i < l.length; i += 2) take(l[i], l[i + 1])
      for (const s of shape.segments) for (let i = 0; i < s.length; i += 4) take(s[i], s[i + 1])
      for (const p of shape.points) take(p.x, p.y)
    }
    return hit
  }
  const show = (h: Hover | null) => {
    if (!h && !hovered.current) return
    hovered.current = h
    setHover(h)
    schedule.current(dragging.current !== null)
  }

  /** Measures from the first two fingers down; any more are along for the ride. */
  const pinch = () => {
    const [a, b] = [...pointers.current.values()]
    dragging.current = { mode: 'pinch', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, dist: Math.hypot(a.x - b.x, a.y - b.y), moved: true }
  }
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    const p = local(e)
    pointers.current.set(e.pointerId, p)
    canvas.current?.setPointerCapture(e.pointerId)
    if (pointers.current.size > 1) { pinch(); setBox(null); show(null); return }
    if (boxMode) { dragging.current = { mode: 'box', ...p, moved: false }; return }
    const grip = gripAt(p.x, p.y, e.pointerType === 'mouse' ? 14 : 24)
    if (grip) {
      dragging.current = { mode: 'grip', grip: grip.id, ...p, moved: false }
    } else dragging.current = { mode: 'pan', ...p, moved: false }
    setCursor('grabbing')
  }

  const move = (e: React.PointerEvent) => {
    const p = local(e)
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, p)
    const d = dragging.current
    const v = viewport()
    if (!d) {
      const grip = gripAt(p.x, p.y, 14)
      setCursor(boxMode ? 'crosshair' : grip ? (grip.role === 'bound' || grip.role === 'tangent' ? 'ew-resize' : 'move') : 'grab')
      if (grip) { const [px, py] = toScreen(v, grip.x, grip.y); show({ x: grip.x, y: grip.y, px, py, color: '', kind: null, role: grip.role, label: '' }) } else show(probe(p.x, p.y))
      return
    }
    if (!d.moved && Math.hypot(p.x - d.x, p.y - d.y) < 4) return
    const g = useGraph.getState()
    // Everything until release becomes a single undo step; a mere touch is none.
    if (!d.moved && d.mode === 'grip') g.checkpoint({ fresh: true })
    d.moved = true
    if (d.mode === 'pinch') {
      const [a, b] = [...pointers.current.values()]
      if (!a || !b) return
      const [mx, my, dist] = [(a.x + b.x) / 2, (a.y + b.y) / 2, Math.hypot(a.x - b.x, a.y - b.y)]
      g.setView({ cx: v.cx - (mx - d.x) * v.ux, cy: v.cy + (my - d.y) * v.uy })
      const [x, y] = toWorld(viewport(), mx, my)
      if (dist > 0 && d.dist) g.zoom(d.dist / dist, { x, y })
      Object.assign(d, { x: mx, y: my, dist })
    } else if (d.mode === 'pan') {
      show(null)
      g.setView({ cx: v.cx - (p.x - d.x) * v.ux, cy: v.cy + (p.y - d.y) * v.uy })
      Object.assign(d, p)
    } else if (d.mode === 'box') setBox({ x: Math.min(d.x, p.x), y: Math.min(d.y, p.y), w: Math.abs(p.x - d.x), h: Math.abs(p.y - d.y) })
    else {
      // Look the grip up afresh: the equation it came from was just rewritten.
      const grip = built.current?.grips.find((q) => q.id === d.grip)
      if (!grip) return
      grip.drag(...toWorld(v, p.x, p.y))
      const [px, py] = toScreen(v, grip.x, grip.y)
      show({ x: grip.x, y: grip.y, px, py, color: '', kind: null, role: grip.role, label: '' })
    }
  }

  const up = (e: React.PointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return
    const d = dragging.current
    if (d?.mode === 'pinch' && pointers.current.size > 1) { pinch(); return }
    if (d?.mode === 'pinch' && pointers.current.size === 1) {
      const [p] = pointers.current.values()
      dragging.current = { mode: 'pan', ...p, moved: true }
      return
    }
    dragging.current = null
    setCursor(boxMode ? 'crosshair' : 'grab')
    schedule.current()
    if (!d) return
    if (d.mode === 'box') {
      // The system taking a touch away is not the user letting go.
      if (box && box.w > 8 && box.h > 8 && e.type !== 'pointercancel') {
        const v = viewport()
        const [x0, y1] = toWorld(v, box.x, box.y)
        const [x1, y0] = toWorld(v, box.x + box.w, box.y + box.h)
        useGraph.getState().fit(x0, x1, y0, y1)
      }
      setBox(null)
      setBoxMode(false)
      setCursor('grab')
    } else if (!d.moved && d.mode === 'pan' && e.type !== 'pointercancel') {
      const h = probe(d.x, d.y)
      if (h?.item) useGraph.getState().select(h.item)
      show(h)
    }
  }

  const keys = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const { view, size, setView } = useGraph.getState()
    const [dx, dy] = [size.w * view.ux * 0.08, size.h * view.uy * 0.08]
    const act: Record<string, () => void> = {
      ArrowLeft: () => setView({ cx: view.cx - dx }), ArrowRight: () => setView({ cx: view.cx + dx }), ArrowUp: () => setView({ cy: view.cy + dy }), ArrowDown: () => setView({ cy: view.cy - dy }),
      '+': () => zoom(0.8), '=': () => zoom(0.8), '-': () => zoom(1.25), '0': home,
    }
    const run = act[e.key]
    if (run) { e.preventDefault(); e.stopPropagation(); run() }
  }
  const { home } = useGraph.getState()
  const save = (kind: 'png' | 'svg') => { void exportGraph(kind, clear).then((saved) => { if (saved && !NATIVE) useUi.getState().notify(t.graph.exported) }) }
  const shareLabel = NATIVE ? t.graph.shareLink : t.graph.share

  const scale = useGraph((s) => s.view)
  const w = useGraph((s) => s.size.w)
  const tool = 'btn btn-icon !bg-raised shadow-card'
  return (
    <div ref={host} className={`relative overflow-hidden ${className}`}>
      <canvas
        ref={canvas} tabIndex={0} role="application" aria-label={t.graph.canvas} className="absolute inset-0 size-full touch-none -outline-offset-2 select-none" style={{ cursor }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => { if (!dragging.current) show(null) }} onKeyDown={keys}
        onDoubleClick={(e) => { const p = local(e); const [x, y] = toWorld(viewport(), p.x, p.y); zoom(0.5, { x, y }) }}
      />
      {box && <div className="pointer-events-none absolute border-2 border-accent bg-accent/10" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />}
      {hover && (
        <div
          className="float pointer-events-none absolute z-10 px-2.5 py-1.5 text-xs whitespace-nowrap" role="status"
          style={{ left: hover.px + (hover.px > w - 170 ? -12 : 12), top: Math.max(4, hover.py - 14), transform: `translate(${hover.px > w - 170 ? '-100%' : '0'}, -100%)` }}
        >
          {(hover.kind || hover.role) && <div className="font-medium">{hover.kind ? t.graph.kinds[hover.kind] : hover.role === 'tangent' ? t.graph.tangent : hover.role && hover.role !== 'bound' ? t.graph.handle[hover.role] : ''}</div>}
          <div dir="ltr" className="font-mono">{hover.role === 'bound' ? `x = ${formatForScale(hover.x, scale.ux)}` : `(${formatForScale(hover.x, scale.ux)}, ${formatForScale(hover.y, scale.uy)})`}</div>
        </div>
      )}
      {/* On a short canvas the buttons continue in a second column rather than run off the bottom. */}
      <div className="absolute end-3 top-3 flex max-h-[calc(100%-1.5rem)] flex-col flex-wrap-reverse content-start gap-1.5">
        <button type="button" className={tool} aria-label={t.graph.zoomIn} title={t.graph.zoomIn} onClick={() => zoom(0.7)}><ZoomIn size={18} /></button>
        <button type="button" className={tool} aria-label={t.graph.zoomOut} title={t.graph.zoomOut} onClick={() => zoom(1 / 0.7)}><ZoomOut size={18} /></button>
        <button type="button" className={tool} aria-label={t.graph.home} title={t.graph.home} onClick={home}><House size={18} /></button>
        <button type="button" className={`${tool} max-sm:hidden ${boxMode ? '!bg-accent-soft' : ''}`} aria-pressed={boxMode} aria-label={t.graph.box} title={t.graph.box} onClick={() => { setBoxMode(!boxMode); setCursor(boxMode ? 'grab' : 'crosshair') }}><BoxSelect size={18} /></button>
        <Menu
          className={tool} label={t.graph.options} trigger={<Settings2 size={18} />}
          items={[
            { label: t.graph.lock, checked: lockAspect, onSelect: () => setOption({ lockAspect: !lockAspect }) }, { label: t.graph.pi, checked: piTicks, onSelect: () => setOption({ piTicks: !piTicks }) },
            { label: t.graph.grid, checked: grid, onSelect: () => setOption({ grid: !grid }) }, { label: t.graph.features, checked: features, onSelect: () => setOption({ features: !features }) },
          ]}
        />
        <Menu
          className={tool} label={t.graph.exportAs} trigger={<Download size={18} />}
          items={[{ label: t.graph.png, onSelect: () => save('png') }, { label: t.graph.svg, onSelect: () => save('svg') }, { label: t.graph.transparent, checked: clear, onSelect: () => setClear(!clear) }, NATIVE && { label: t.graph.shareImage, onSelect: () => void shareImage(clear, t.graph.shareImage) }, { label: shareLabel, onSelect: shareGraph }]}
        />
        <button type="button" className={`${tool} max-sm:hidden`} aria-label={shareLabel} title={shareLabel} onClick={shareGraph}><Link2 size={18} /></button>
      </div>
    </div>
  )
}
