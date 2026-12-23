import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { GraphPreset } from '@/data/bagrutFormulas/types'
import { normalizeInput } from '@/engine/tokenizer'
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
  past: GraphItem[][]
  future: GraphItem[][]
  /** `quiet` skips the undo stack, for changes that arrive many times per second. */
  update: (id: string, patch: Partial<GraphItem>, quiet?: boolean) => void
  add: (src: string, patch?: Partial<GraphItem>) => string
  remove: (id: string) => void
  clear: () => void
  checkpoint: () => void
  undo: () => void
  redo: () => void
  select: (id: string | null) => void
  setView: (v: Partial<View>) => void
  setSize: (w: number, h: number) => void
  fit: (x0: number, x1: number, y0?: number, y1?: number) => void
  zoom: (factor: number, at?: { x: number; y: number }) => void
  setOption: (patch: Partial<Pick<GraphStore, 'lockAspect' | 'piTicks' | 'grid' | 'features'>>) => void
  setStats: (patch: Partial<StatsState>) => void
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
const limitUnits = (u: number) => Math.min(1e8, Math.max(1e-9, u))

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
      past: [],
      future: [],
      checkpoint: () => set((s) => (s.past[s.past.length - 1] === s.items ? s : { past: [...s.past.slice(-60), s.items], future: [] })),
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
      undo: () => set((s) => (s.past.length ? { items: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.items, ...s.future] } : s)),
      redo: () => set((s) => (s.future.length ? { items: s.future[0], future: s.future.slice(1), past: [...s.past, s.items] } : s)),
      select: (selected) => set({ selected }),
      setView: (v) => set((s) => {
        const next = { ...s.view, ...v }
        return { view: { ...next, ux: limitUnits(next.ux), uy: limitUnits(next.uy) } }
      }),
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
        if (y0 === undefined || y1 === undefined) { set({ view: { cx: (x0 + x1) / 2, cy: 0, ux, uy: ux } }); return }
        const uy = (y1 - y0) / size.h
        const u = Math.max(ux, uy)
        set({ view: { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, ux: lockAspect ? u : ux, uy: lockAspect ? u : uy } })
      },
      zoom: (k, at) => set((s) => {
        const p = at ?? { x: s.view.cx, y: s.view.cy }
        const [ux, uy] = [limitUnits(s.view.ux * k), limitUnits(s.view.uy * k)]
        // Keep the point under the pointer still.
        return { view: { ux, uy, cx: p.x - (p.x - s.view.cx) * (ux / s.view.ux), cy: p.y - (p.y - s.view.cy) * (uy / s.view.uy) } }
      }),
      setOption: (patch) => set((s) => ({ ...patch, ...(patch.lockAspect ? { view: { ...s.view, uy: s.view.ux } } : {}) })),
      setStats: (patch) => set((s) => ({ stats: { ...s.stats, ...patch } })),
      loadPreset: (p, replace = true) => {
        const g = get()
        g.checkpoint()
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
        set({ items, selected: first?.id ?? null, lockAspect: true, piTicks: p.angle === 'RAD' && p.exprs.some((e) => /sin|cos|tan/.test(e)), stats: { ...g.stats, mode: 'off' } })
        const [a, b] = p.view ?? [-10, 10]
        get().fit(a, b)
      },
      replaceAll: ({ items, view }) => set({ items, view, past: [], future: [], selected: null }),
    }),
    {
      name: 'oc-graph', storage, version: 1,
      partialize: ({ items, view, lockAspect, piTicks, grid, features, stats }) => ({ items, view, lockAspect, piTicks, grid, features, stats }),
    },
  ),
)
