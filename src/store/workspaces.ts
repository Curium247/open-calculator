import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { checkName, type VarDef } from '@/engine/variables'
import { useCalc, type Entry } from './calculator'
import { HOME, useGraph, type GraphItem, type View } from './graph'
import { storage, uid } from './persist'
import { useVars } from './variables'

export interface Snapshot {
  calc: { input: string; entries: Entry[]; memory: number | null }
  vars: VarDef[]
  graph: { items: GraphItem[]; view: View }
}
export interface Workspace { id: string; name: string; savedAt: number; data: Snapshot }

const EMPTY: Snapshot = { calc: { input: '', entries: [], memory: null }, vars: [], graph: { items: [], view: HOME } }

export function capture(): Snapshot {
  const { input, entries, memory } = useCalc.getState()
  const { items, view } = useGraph.getState()
  return { calc: { input, entries, memory }, vars: useVars.getState().defs, graph: { items, view } }
}
export function restore(s: Snapshot): void {
  useVars.getState().replaceAll(s.vars)
  useCalc.getState().replaceAll(s.calc)
  useGraph.getState().replaceAll(s.graph)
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

// ------------------------------------------------------------------ validation

type Obj = Record<string, unknown>
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x)
const str = (x: unknown, max = 2000): string => (typeof x === 'string' ? x.slice(0, max) : '')
const num = (x: unknown, or: number): number => (typeof x === 'number' && Number.isFinite(x) ? x : or)
const pair = (x: unknown): [number, number] | null => (Array.isArray(x) && x.length === 2 && x.every((v) => typeof v === 'number' && Number.isFinite(v)) ? [x[0], x[1]] : null)

export function cleanVars(x: unknown): VarDef[] {
  if (!Array.isArray(x)) return []
  const seen: string[] = []
  return x.filter(isObj).slice(0, 200).flatMap((v): VarDef[] => {
    const name = str(v.name, 40)
    if (checkName(name, seen)) return []
    seen.push(name)
    const s = isObj(v.slider) ? { min: num(v.slider.min, -10), max: num(v.slider.max, 10), step: num(v.slider.step, 0.1) } : undefined
    return [{ name, expr: str(v.expr, 500), slider: s && s.max > s.min && s.step > 0 ? s : undefined }]
  })
}

export function cleanItems(x: unknown): GraphItem[] {
  if (!Array.isArray(x)) return []
  return x.filter(isObj).slice(0, 60).map((i): GraphItem => {
    const b = isObj(i.between) ? i.between : null
    return {
      id: str(i.id, 40) || uid(), src: str(i.src, 500), color: Math.abs(Math.trunc(num(i.color, 0))) % 8, visible: i.visible !== false, derivative: i.derivative === true,
      tangent: typeof i.tangent === 'number' && Number.isFinite(i.tangent) ? i.tangent : null, integral: pair(i.integral),
      between: b ? { id: str(b.id, 40), a: num(b.a, 0), b: num(b.b, 1) } : null,
    }
  })
}

/** Imported files are untrusted: rebuild the structure field by field instead of casting it. */
export function parseWorkspace(text: string): Workspace | null {
  let j: unknown
  try { j = JSON.parse(text) } catch { return null }
  if (!isObj(j) || j.app !== 'open-calculator' || !isObj(j.data)) return null
  const { calc, vars, graph } = j.data
  const c = isObj(calc) ? calc : {}
  const g = isObj(graph) ? graph : {}
  const v = isObj(g.view) ? g.view : {}
  const entries = (Array.isArray(c.entries) ? c.entries : []).filter(isObj).slice(-200).map((e): Entry => ({
    id: str(e.id, 40) || uid(), src: str(e.src), at: num(e.at, 0), pinned: e.pinned === true, ansRef: typeof e.ansRef === 'string' ? e.ansRef : null,
    ...(typeof e.ansValue === 'number' ? { ansValue: e.ansValue } : {}),
  }))
  return {
    id: uid(), name: str(j.name, 80), savedAt: Date.now(),
    data: {
      calc: { input: str(c.input), entries, memory: typeof c.memory === 'number' && Number.isFinite(c.memory) ? c.memory : null },
      vars: cleanVars(vars),
      graph: { items: cleanItems(g.items), view: { cx: num(v.cx, 0), cy: num(v.cy, 0), ux: Math.abs(num(v.ux, HOME.ux)) || HOME.ux, uy: Math.abs(num(v.uy, HOME.uy)) || HOME.uy } },
    },
  }
}
