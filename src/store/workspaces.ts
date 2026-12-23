import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AngleMode } from '@/engine/exact'
import type { VarDef } from '@/engine/variables'
import { useCalc, type Entry } from './calculator'
import { cleanSnapshot, isObj } from './clean'
import { HOME, STATS_DEFAULT, useGraph, type GraphItem, type StatsState, type View } from './graph'
import { storage, uid } from './persist'
import { useSettings } from './settings'
import { useVars } from './variables'

export { cleanItems, cleanVars } from './clean'

export interface GraphOptions { lockAspect: boolean; piTicks: boolean; grid: boolean; features: boolean; stats: StatsState }
export interface Snapshot {
  calc: { input: string; entries: Entry[]; memory: number | null }
  vars: VarDef[]
  graph: { items: GraphItem[]; view: View } & Partial<Pick<GraphOptions, 'lockAspect' | 'piTicks' | 'stats'>>
  /** What the lines were worked out with: the same line gives another answer in other units. */
  units?: { angle: AngleMode; complex: boolean }
}
export interface Workspace { id: string; name: string; savedAt: number; data: Snapshot }

const EMPTY: Snapshot = { calc: { input: '', entries: [], memory: null }, vars: [], graph: { items: [], view: HOME, lockAspect: true, piTicks: false, stats: STATS_DEFAULT } }

export function capture(): Snapshot {
  const { input, entries, memory } = useCalc.getState()
  const { items, view, lockAspect, piTicks, stats } = useGraph.getState()
  const { angle, complex } = useSettings.getState()
  return { calc: { input, entries, memory }, vars: useVars.getState().defs, graph: { items, view, lockAspect, piTicks, stats }, units: { angle, complex } }
}
export function restore(s: Snapshot): void {
  useVars.getState().replaceAll(s.vars)
  useCalc.getState().replaceAll(s.calc)
  const { items, view, ...options } = s.graph
  useGraph.getState().replaceAll({ items, view })
  // Files from before these were kept show their graphs, on the scales they had.
  useGraph.setState({ lockAspect: view.ux === view.uy, stats: STATS_DEFAULT, ...options })
  if (s.units) useSettings.getState().set(s.units)
}

interface WorkspaceStore {
  list: Workspace[]
  current: string
  create: (name: string, copy: boolean) => void
  switchTo: (id: string) => void
  rename: (id: string, name: string) => void
  remove: (id: string) => void
  importJson: (text: string) => boolean
}

export const useWorkspaces = create<WorkspaceStore>()(
  persist(
    (set, get) => {
      /** The open workspace lives in the other stores; write it back before leaving it. */
      const saved = (): Workspace[] => get().list.map((w) => (w.id === get().current ? { ...w, data: capture(), savedAt: Date.now() } : w))
      return {
        list: [{ id: 'main', name: '', savedAt: 0, data: EMPTY }],
        current: 'main',
        create: (name, copy) => {
          const w: Workspace = { id: uid(), name, savedAt: Date.now(), data: copy ? capture() : EMPTY }
          set({ list: [...saved(), w], current: w.id })
          restore(w.data)
        },
        switchTo: (id) => {
          if (id === get().current) return
          const list = saved()
          const w = list.find((x) => x.id === id)
          if (!w) return
          set({ list, current: id })
          restore(w.data)
        },
        rename: (id, name) => set((s) => ({ list: s.list.map((w) => (w.id === id ? { ...w, name } : w)) })),
        remove: (id) => {
          const { list, current } = get()
          if (list.length < 2) return
          const left = list.filter((w) => w.id !== id)
          if (id === current) { set({ list: left, current: left[0].id }); restore(left[0].data) } else set({ list: left })
        },
        importJson: (text) => {
          const w = parseWorkspace(text)
          if (!w) return false
          set({ list: [...saved(), w], current: w.id })
          restore(w.data)
          return true
        },
      }
    },
    { name: 'oc-workspaces', storage, version: 1 },
  ),
)

export const exportJson = (w: Workspace): string =>
  JSON.stringify({ app: 'open-calculator', version: 1, name: w.name, savedAt: Date.now(), data: w.id === useWorkspaces.getState().current ? capture() : w.data }, null, 2)

/** Imported files are untrusted, so the contents are rebuilt instead of cast. */
export function parseWorkspace(text: string): Workspace | null {
  let j: unknown
  try { j = JSON.parse(text) } catch { return null }
  if (!isObj(j) || j.app !== 'open-calculator' || !isObj(j.data)) return null
  return { id: uid(), name: typeof j.name === 'string' ? j.name.slice(0, 80) : '', savedAt: Date.now(), data: cleanSnapshot(j.data) }
}
