import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { binomPdf, normalPdf } from '@/engine/numeric'
import type { AngleMode } from '@/engine/exact'
import type { GraphPreset } from '@/data/bagrutFormulas/types'
import { normalizeInput } from '@/engine/tokenizer'
import type { VarDef } from '@/engine/variables'
import { storage, uid } from './persist'
import { useSettings } from './settings'
import { numText, useVars } from './variables'

export interface GraphItem {
  id: string
  src: string
  color: number
  visible: boolean
  derivative: boolean
  /** x₀ of the tangent line. */
  tangent: number | null
  integral: [number, number] | null
  /** Shade the area to another curve. */
  between: { id: string; a: number; b: number } | null
}

/** Centre of the viewport and maths units per CSS pixel on each axis. */
export interface View { cx: number; cy: number; ux: number; uy: number }
export interface StatsState {
  mode: 'off' | 'normal' | 'binomial'
  mu: number; sigma: number; lo: number; hi: number
  n: number; p: number; kLo: number; kHi: number
}

interface GraphStore {
  items: GraphItem[]
  view: View
  size: { w: number; h: number }
  /** x-range to show as soon as the canvas has a size. */
  pendingFit: [number, number] | [number, number, number, number] | null
  lockAspect: boolean
  piTicks: boolean
  grid: boolean
  features: boolean
  stats: StatsState
  selected: string | null
  /** What the equations looked like before a distribution took over the canvas. */
  before: { view: View; lockAspect: boolean } | null
  past: GraphItem[][]
  future: GraphItem[][]
  /** `quiet` skips the undo stack, for changes that arrive many times per second. */
  update: (id: string, patch: Partial<GraphItem>, quiet?: boolean) => void
  add: (src: string, patch?: Partial<GraphItem>) => string
  remove: (id: string) => void
  clear: () => void
  /**
   * `fresh` records a step even if the equations have not changed, for drags that move variables.
   * `vars` also lets undo take back every variable and the angle unit set in the same go, for presets and links;
   * call it before setting them.
   */
  checkpoint: (opts?: { fresh?: boolean; vars?: boolean }) => void
  /** Remembers a variable's definition in the latest step, so undo can bring it back. */
  keepVar: (name: string) => void
  undo: () => void
  redo: () => void
  select: (id: string | null) => void
  setView: (v: Partial<View>) => void
  setSize: (w: number, h: number) => void
  fit: (x0: number, x1: number, y0?: number, y1?: number) => void
  zoom: (factor: number, at?: { x: number; y: number }) => void
  setOption: (patch: Partial<Pick<GraphStore, 'lockAspect' | 'piTicks' | 'grid' | 'features'>>) => void
  setStats: (patch: Partial<StatsState>) => void
  /** Shows everything: the whole distribution, or the standard view. */
  home: () => void
  loadPreset: (p: GraphPreset, replace?: boolean) => void
  replaceAll: (d: { items: GraphItem[]; view: View }) => void
}

export const HOME: View = { cx: 0, cy: 0, ux: 1 / 40, uy: 1 / 40 }
export const STATS_DEFAULT: StatsState = { mode: 'off', mu: 0, sigma: 1, lo: -1, hi: 1, n: 10, p: 0.5, kLo: 4, kHi: 6 }
export const COLORS = 8

const blank = (src: string, color: number): GraphItem => ({ id: uid(), src: normalizeInput(src), color, visible: true, derivative: false, tangent: null, integral: null, between: null })
const nextColor = (items: GraphItem[]): number => {
  for (let c = 0; c < COLORS; c++) if (!items.some((i) => i.color === c)) return c
  return items.length % COLORS
}
const finite = (v: number, or: number) => (Number.isFinite(v) ? v : or)
/**
 * A view the renderer can handle. Far from the origin a pixel must stay well above the spacing
 * of floating-point numbers, or grid lines and curves collapse onto each other.
 */
export function steady(v: View): View {
  const [cx, cy] = [v.cx, v.cy].map((c) => Math.min(1e12, Math.max(-1e12, finite(c, 0))))
  const limit = (u: number, c: number) => Math.min(1e8, Math.max(1e-9, Math.abs(c) * 1e-12, finite(u, HOME.ux)))
  const [ux, uy] = [limit(v.ux, cx), limit(v.uy, cy)]
  return v.ux === v.uy ? { cx, cy, ux: Math.max(ux, uy), uy: Math.max(ux, uy) } : { cx, cy, ux, uy }
}

/** Frames the whole distribution; the y axis needs its own scale because densities are tiny. */
const statsFrame = (s: StatsState): [number, number, number, number] => {
  if (s.mode === 'normal') { const top = normalPdf(s.mu, s.mu, s.sigma); return [s.mu - 4.4 * s.sigma, s.mu + 4.4 * s.sigma, -0.14 * top, 1.18 * top] }
  const top = Math.max(...Array.from({ length: s.n + 1 }, (_, k) => binomPdf(s.n, s.p, k)))
  return [-1.2, s.n + 1.2, -0.14 * top, 1.2 * top]
}

/** What variables were before a step changed them, by the undo step that precedes it; null if there was none. */
type Defs = Record<string, VarDef | null>
/** `angle` is the unit before the step and the one it switched to, for presets and links that need another. */
interface Changed { defs: Defs; angle?: [was: AngleMode, is: AngleMode] }
const driven = new WeakMap<GraphItem[], Changed | (() => Changed)>()
/** The variables that differ from `then`, as they were, and the angle unit; looked at once the code that sets them has run. */
function changedSince(then: VarDef[], was: AngleMode): () => Changed {
  let found: Changed | null = null
  const look = () => {
    if (found) return found
    const now = useVars.getState().defs
    const old = (n: string) => then.find((d) => d.name === n) ?? null
    const is = useSettings.getState().angle
    const defs: Defs = Object.fromEntries([...new Set([...then, ...now].map((d) => d.name))].filter((n) => old(n) !== (now.find((d) => d.name === n) ?? null)).map((n) => [n, old(n)]))
    return (found = is === was ? { defs } : { defs, angle: [was, is] })
  }
  queueMicrotask(look)
  return look
}
/** Puts back the variables and the angle unit stored with a step and returns the present equations with the values they replace. */
function swapVars(to: GraphItem[], now: GraphItem[]): GraphItem[] {
  const entry = driven.get(to)
  if (!entry) return now
  // Used up: `to` is about to be the present, and later steps may start from it.
  driven.delete(to)
  const { defs: saved, angle } = typeof entry === 'function' ? entry() : entry
  const { defs, playing } = useVars.getState()
  const mine: Defs = Object.fromEntries(Object.keys(saved).map((n) => [n, defs.find((d) => d.name === n) ?? null]))
  const kept = defs.flatMap((d) => (Object.hasOwn(saved, d.name) ? (saved[d.name] ?? []) : d))
  const back = Object.entries(saved).flatMap(([n, d]) => (d && !mine[n] ? d : []))
  useVars.setState({ defs: [...kept, ...back], playing: playing.filter((n) => !Object.hasOwn(saved, n)) })
  // A unit chosen by hand since then stays.
  const turn = angle && useSettings.getState().angle === angle[1]
  if (turn) useSettings.getState().set({ angle: angle[0] })
  const copy = [...now]
  driven.set(copy, turn ? { defs: mine, angle: [angle[1], angle[0]] } : { defs: mine })
  return copy
}

export const useGraph = create<GraphStore>()(
  persist(
    (set, get) => ({
      items: [],
      view: HOME,
      size: { w: 0, h: 0 },
      pendingFit: null,
      lockAspect: true,
      piTicks: false,
      grid: true,
      features: true,
      stats: STATS_DEFAULT,
      selected: null,
      before: null,
      past: [],
      future: [],
      checkpoint: ({ fresh = false, vars = false } = {}) => {
        const { past, items } = get()
        const same = past.at(-1) === items
        if (same && !fresh && !vars) return
        const step = fresh || vars ? [...items] : items
        set({ past: [...past.slice(same ? 0 : -60, same ? -1 : undefined), step], future: [] })
        if (vars) driven.set(step, changedSince(useVars.getState().defs, useSettings.getState().angle))
      },
      keepVar: (name) => {
        const step = get().past.at(-1)
        const def = useVars.getState().defs.find((d) => d.name === name)
        if (!step || !def) return
        const saved = driven.get(step) ?? { defs: {} }
        if (typeof saved === 'function') return
        if (!Object.hasOwn(saved.defs, name)) driven.set(step, { ...saved, defs: { ...saved.defs, [name]: def } })
      },
      update: (id, patch, quiet = false) => {
        if (!quiet) get().checkpoint()
        const clean = patch.src === undefined ? patch : { ...patch, src: normalizeInput(patch.src) }
        set((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, ...clean } : i)) }))
      },
      add: (src, patch = {}) => {
        get().checkpoint()
        const item = { ...blank(src, nextColor(get().items)), ...patch }
        set((s) => ({ items: [...s.items, item], selected: item.id }))
        return item.id
      },
      remove: (id) => {
        get().checkpoint()
        set((s) => ({ items: s.items.filter((i) => i.id !== id).map((i) => (i.between?.id === id ? { ...i, between: null } : i)), selected: s.selected === id ? null : s.selected }))
      },
      clear: () => { get().checkpoint(); set({ items: [], selected: null }) },
      undo: () => {
        const { past, future, items } = get()
        const to = past.at(-1)
        if (to) set({ items: to, past: past.slice(0, -1), future: [swapVars(to, items), ...future] })
      },
      redo: () => {
        const { past, future, items } = get()
        const [to, ...rest] = future
        if (to) set({ items: to, past: [...past, swapVars(to, items)], future: rest })
      },
      select: (selected) => set({ selected }),
      setView: (v) => set((s) => ({ view: steady({ ...s.view, ...v }) })),
      setSize: (w, h) => {
        const { pendingFit, fit, size } = get()
        if (w === size.w && h === size.h) return
        set({ size: { w, h } })
        if (pendingFit && w && h) { set({ pendingFit: null }); fit(...(pendingFit as [number, number])) }
      },
      fit: (x0, x1, y0, y1) => {
        const { size, lockAspect } = get()
        if (!size.w || !size.h) { set({ pendingFit: y0 === undefined || y1 === undefined ? [x0, x1] : [x0, x1, y0, y1] }); return }
        const ux = (x1 - x0) / size.w
        if (y0 === undefined || y1 === undefined) { set({ view: steady({ cx: (x0 + x1) / 2, cy: 0, ux, uy: ux }) }); return }
        const uy = (y1 - y0) / size.h
        const u = Math.max(ux, uy)
        set({ view: steady({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, ux: lockAspect ? u : ux, uy: lockAspect ? u : uy }) })
      },
      zoom: (k, at) => set((s) => {
        const p = at ?? { x: s.view.cx, y: s.view.cy }
        const { ux, uy } = steady({ ...s.view, ux: s.view.ux * k, uy: s.view.uy * k })
        // Keep the point under the pointer still.
        return { view: steady({ ux, uy, cx: p.x - (p.x - s.view.cx) * (ux / s.view.ux), cy: p.y - (p.y - s.view.cy) * (uy / s.view.uy) }) }
      }),
      setOption: (patch) => set((s) => ({ ...patch, ...(patch.lockAspect ? { view: { ...s.view, uy: s.view.ux } } : {}) })),
      setStats: (patch) => set((s) => {
        const stats = { ...s.stats, ...patch }
        const [was, is] = [s.stats.mode !== 'off', stats.mode !== 'off']
        if (was === is) return { stats }
        // A distribution needs a view of its own; the equations get theirs back afterwards.
        return is ? { stats, before: { view: s.view, lockAspect: s.lockAspect } } : { stats, ...(s.before ?? { view: HOME, lockAspect: true }), before: null }
      }),
      home: () => {
        const { stats, fit, setView } = get()
        if (stats.mode === 'off') { setView(HOME); return }
        set({ lockAspect: false })
        fit(...statsFrame(stats))
      },
      loadPreset: (p, replace = true) => {
        const g = get()
        // A preset brings its own a, b, m…; undo gives the student's back.
        g.checkpoint({ vars: true })
        const items: GraphItem[] = replace ? [] : [...g.items]
        const made = p.exprs.map((src) => { const it = blank(src, nextColor(items)); items.push(it); return it })
        const first = made[0]
        if (first) {
          first.derivative = p.derivative ?? false
          first.tangent = p.tangent ?? null
          first.integral = p.integral ?? null
          if (p.between && made[1]) first.between = { id: made[1].id, a: p.between[0], b: p.between[1] }
        }
        for (const [name, [v, min, max, step]] of Object.entries(p.sliders ?? {})) useVars.getState().setVar(name, numText(v), { min, max, step })
        if (p.angle) useSettings.getState().set({ angle: p.angle })
        set({ items, selected: first?.id ?? null, lockAspect: true, piTicks: p.angle === 'RAD' && p.exprs.some((e) => /sin|cos|tan/.test(e)), stats: { ...g.stats, mode: 'off' }, before: null })
        const [a, b] = p.view ?? [-10, 10]
        get().fit(a, b)
      },
      // A distribution left open would hide the equations being loaded.
      replaceAll: ({ items, view }) => set((s) => ({ items, view: steady(view), past: [], future: [], selected: null, before: null, ...(s.stats.mode === 'off' ? {} : { stats: { ...s.stats, mode: 'off' as const }, lockAspect: true }) })),
    }),
    {
      name: 'oc-graph', storage, version: 1,
      partialize: ({ items, view, lockAspect, piTicks, grid, features, stats, before }) => ({ items, view, lockAspect, piTicks, grid, features, stats, before }),
    },
  ),
)
