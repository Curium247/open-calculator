import { useMemo } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Env } from '@/engine/evaluate'
import type { AngleMode } from '@/engine/exact'
import { resolveVariables, type Slider, type VarDef, type VarResult } from '@/engine/variables'
import { storage } from './persist'
import { useSettings } from './settings'

interface VarStore {
  defs: VarDef[]
  /** Names currently animating; never persisted. */
  playing: string[]
  /** Variable picked out in every equation on screen. */
  highlight: string | null
  setVar: (name: string, expr: string, slider?: Slider) => void
  setMany: (values: Record<string, number>) => void
  setSlider: (name: string, slider: Slider | undefined) => void
  remove: (name: string) => void
  togglePlay: (name: string) => void
  setHighlight: (name: string | null) => void
  replaceAll: (defs: VarDef[]) => void
}

/** Always in plain digits: the parser reads the "e" of 1.5e-7 as Euler's number. */
export function numText(v: number, digits = 10): string {
  const s = String(Number(v.toPrecision(digits)))
  return s.includes('e') ? v.toLocaleString('en-US', { useGrouping: false, maximumSignificantDigits: digits }) : s
}

/** A range that contains v and feels right for its size. */
export function defaultSlider(v = 1): Slider {
  const reach = Math.max(5, 10 ** Math.ceil(Math.log10(Math.max(1, Math.abs(v)))))
  return { min: -reach, max: reach, step: reach / 100 >= 1 ? 1 : reach / 100 >= 0.1 ? 0.1 : 0.05 }
}

export const useVars = create<VarStore>()(
  persist(
    (set) => ({
      defs: [],
      playing: [],
      highlight: null,
      setVar: (name, expr, slider) => set((s) => {
        const old = s.defs.find((d) => d.name === name)
        if (!old) return { defs: [...s.defs, { name, expr, slider }] }
        const next = { ...old, expr, slider: slider ?? old.slider }
        const n = Number(expr)
        // A typed value outside the track stretches the track rather than being clipped.
        if (next.slider && expr.trim() && Number.isFinite(n)) next.slider = { ...next.slider, min: Math.min(next.slider.min, n), max: Math.max(next.slider.max, n) }
        return { defs: s.defs.map((d) => (d === old ? next : d)) }
      }),
      setMany: (values) => set((s) => ({ defs: s.defs.map((d) => (d.name in values ? { ...d, expr: numText(values[d.name]) } : d)) })),
      setSlider: (name, slider) => set((s) => ({ defs: s.defs.map((d) => (d.name === name ? { ...d, slider } : d)), playing: slider ? s.playing : s.playing.filter((p) => p !== name) })),
      remove: (name) => set((s) => ({ defs: s.defs.filter((d) => d.name !== name), playing: s.playing.filter((p) => p !== name), highlight: s.highlight === name ? null : s.highlight })),
      togglePlay: (name) => set((s) => ({ playing: s.playing.includes(name) ? s.playing.filter((p) => p !== name) : [...s.playing, name] })),
      setHighlight: (highlight) => set((s) => (s.highlight === highlight ? s : { highlight })),
      replaceAll: (defs) => set({ defs, playing: [], highlight: null }),
    }),
    { name: 'oc-variables', storage, version: 1, partialize: (s) => ({ defs: s.defs }) },
  ),
)

let last: { defs: VarDef[]; angle: AngleMode; complex: boolean; out: { env: Env; results: Map<string, VarResult> } } | null = null
/** Shared by every panel, so one change resolves the dependency graph once. */
export function resolved(defs: VarDef[], angle: AngleMode, complex: boolean) {
  if (last && last.defs === defs && last.angle === angle && last.complex === complex) return last.out
  last = { defs, angle, complex, out: resolveVariables(defs, angle, complex) }
  return last.out
}

export function useEnv() {
  const defs = useVars((s) => s.defs)
  const angle = useSettings((s) => s.angle)
  const complex = useSettings((s) => s.complex)
  return useMemo(() => resolved(defs, angle, complex), [defs, angle, complex])
}
export const currentEnv = () => {
  const { angle, complex } = useSettings.getState()
  return resolved(useVars.getState().defs, angle, complex)
}

/** Advances every playing slider; bounces off the ends. */
const direction = new Map<string, number>()
export function animateSliders(dt: number): void {
  const { defs, playing } = useVars.getState()
  if (!playing.length) return
  const next: Record<string, number> = {}
  for (const name of playing) {
    const d = defs.find((x) => x.name === name)
    if (!d?.slider) continue
    const { min, max } = d.slider
    const v = Number(d.expr)
    let dir = direction.get(name) ?? 1
    let to = (Number.isFinite(v) ? v : min) + (dir * (max - min) * dt) / 6
    if (to >= max) { to = max; dir = -1 } else if (to <= min) { to = min; dir = 1 }
    direction.set(name, dir)
    // Fine enough for the track, or a slider from 0 to 0.01 would round back to where it was.
    next[name] = Number(to.toFixed(Math.min(20, Math.max(4, 4 - Math.floor(Math.log10(max - min))))))
  }
  useVars.getState().setMany(next)
}
