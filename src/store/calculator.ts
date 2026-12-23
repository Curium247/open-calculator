import { useMemo } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { evaluateLine, type LineResult } from '@/engine/calc'
import { isMatrix, type Env, type Value } from '@/engine/evaluate'
import { toSource, type Exact } from '@/engine/exact'
import { resolveFn } from '@/engine/names'
import { normalizeInput } from '@/engine/tokenizer'
import { storage, uid } from './persist'
import { currentEnv, numText, useEnv, useVars } from './variables'

export interface Entry {
  id: string
  src: string
  at: number
  pinned: boolean
  /** Entry whose value Ans refers to. */
  ansRef: string | null
  /** Ans, frozen when the entry it came from is deleted. */
  ansValue?: Value
}

interface CalcStore {
  input: string
  /** Where the caret should go next; the counter makes repeats observable. */
  caret: { start: number; end: number; tick: number }
  entries: Entry[]
  memory: number | null
  past: string[]
  future: string[]
  /** Position while browsing history with ↑ and ↓. */
  browsing: number | null
  setInput: (src: string, caret?: number | [number, number], record?: boolean) => void
  insert: (text: string, back?: number) => void
  backspace: () => void
  clear: () => void
  undo: () => void
  redo: () => void
  commit: () => LineResult | null
  editEntry: (id: string, src: string) => void
  removeEntry: (id: string) => void
  togglePin: (id: string) => void
  clearHistory: () => void
  browse: (dir: -1 | 1) => void
  setMemory: (m: number | null) => void
  replaceAll: (d: { input: string; entries: Entry[]; memory: number | null }) => void
}

const LIMIT = 200

/** Removes lines from the tape. Lines that used their answers keep the values, frozen. */
function drop(entries: Entry[], gone: (e: Entry, i: number) => boolean): Entry[] {
  const out = new Set(entries.filter(gone).map((e) => e.id))
  if (!out.size) return entries
  const left = entries.filter((e) => !out.has(e.id))
  if (!left.some((e) => e.ansRef && out.has(e.ansRef))) return left
  const results = evaluateHistory(entries, currentEnv().env)
  return left.map((e) => (e.ansRef && out.has(e.ansRef) ? { ...e, ansRef: null, ansValue: ansFor(e, results)?.value } : e))
}

const written = (v: Value, exact: Exact | null): string => {
  if (exact) return toSource(exact)
  if (typeof v === 'number') return numText(v, 16)
  if (isMatrix(v)) return `[${v.rows.map((r) => r.map((x) => numText(x, 16)).join(',')).join(';')}]`
  return `${numText(v.re, 16)}+(${numText(v.im, 16)})*i`
}
/** Ans moves on with every line, so a variable made from it takes the value it had. */
function define(line: LineResult | undefined): void {
  const o = line?.outcome
  if (o?.kind === 'assign') useVars.getState().setVar(o.name, line!.uses.includes('Ans') ? written(o.value, o.exact) : o.expr)
}

/** The live selection in the source field, reported by the editor so keypad presses land at the caret. */
export const selection = { start: 0, end: 0 }

export const useCalc = create<CalcStore>()(
  persist(
    (set, get) => ({
      input: '',
      caret: { start: 0, end: 0, tick: 0 },
      entries: [],
      memory: null,
      past: [],
      future: [],
      browsing: null,
      setInput: (raw, caret, record = true) => {
        const src = normalizeInput(raw)
        const s = get()
        const [start, end] = caret === undefined ? [src.length, src.length] : Array.isArray(caret) ? caret : [caret, caret]
        selection.start = start
        selection.end = end
        if (src === s.input) { set({ caret: { start, end, tick: s.caret.tick + 1 } }); return }
        set({ input: src, caret: { start, end, tick: s.caret.tick + 1 }, browsing: null, ...(record ? { past: [...s.past.slice(-99), s.input], future: [] } : {}) })
      },
      insert: (text, back = 0) => {
        const { input, setInput } = get()
        const at = Math.min(selection.start, input.length)
        const to = Math.min(Math.max(selection.end, at), input.length)
        const picked = input.slice(at, to)
        // With text selected, "sin(" wraps it instead of throwing it away.
        const body = picked && /\($/.test(text) ? `${text}${picked})` : back && picked ? text.slice(0, text.length - back) + picked + text.slice(text.length - back) : text
        setInput(input.slice(0, at) + body + input.slice(to), at + body.length - (picked ? 0 : back))
      },
      backspace: () => {
        const { input, setInput } = get()
        let { start } = selection
        const { end } = selection
        if (start === end) {
          if (!start) return
          // Remove "sin(", "sqrt(" and blanks as one unit, the way a calculator key would.
          const before = input.slice(0, start)
          const letters = /([A-Za-z]{2,})\($/.exec(before)?.[1] ?? ''
          // In "2xsin(" only the function goes, not the x in front of it.
          const fn = [...letters].map((_, i) => letters.slice(i)).find((s) => s.length > 1 && resolveFn(s))
          start -= fn ? fn.length + 1 : /(?:\{[^{}]*\}|.)$/su.exec(before)?.[0].length ?? 1
        }
        setInput(input.slice(0, start) + input.slice(end), start)
      },
      clear: () => get().setInput(''),
      undo: () => {
        const { past, future, input, setInput } = get()
        if (!past.length) return
        set({ past: past.slice(0, -1), future: [input, ...future] })
        setInput(past[past.length - 1], undefined, false)
      },
      redo: () => {
        const { past, future, input, setInput } = get()
        if (!future.length) return
        set({ past: [...past, input], future: future.slice(1) })
        setInput(future[0], undefined, false)
      },
      commit: () => {
        const { input, entries } = get()
        const src = input.trim()
        if (!src) return null
        const ansRef = entries[entries.length - 1]?.id ?? null
        const results = evaluateHistory(entries, currentEnv().env)
        const line = evaluateLine(src, withAns(currentEnv().env, ansFor({ ansRef }, results)))
        if (line.outcome.kind === 'error' || line.outcome.kind === 'empty') return line
        define(line)
        const entry: Entry = { id: uid(), src, at: Date.now(), pinned: false, ansRef }
        const over = entries.length - LIMIT
        const kept = drop(entries, (e, i) => !e.pinned && i <= over)
        set({ entries: [...kept, entry] })
        get().setInput('')
        return line
      },
      editEntry: (id, raw) => {
        const src = normalizeInput(raw)
        set((s) => ({ entries: s.entries.map((e) => (e.id === id ? { ...e, src } : e)) }))
        define(evaluateHistory(get().entries, currentEnv().env).get(id))
      },
      removeEntry: (id) => set((s) => ({ entries: drop(s.entries, (e) => e.id === id) })),
      togglePin: (id) => set((s) => ({ entries: s.entries.map((e) => (e.id === id ? { ...e, pinned: !e.pinned } : e)) })),
      clearHistory: () => set((s) => ({ entries: drop(s.entries, (e) => !e.pinned) })),
      browse: (dir) => {
        const { entries, browsing, setInput } = get()
        if (!entries.length) return
        const at = browsing === null ? (dir < 0 ? entries.length - 1 : null) : browsing + dir
        if (at === null || at < 0) return
        if (at >= entries.length) { setInput(''); return }
        setInput(entries[at].src)
        set({ browsing: at })
      },
      setMemory: (memory) => set({ memory }),
      replaceAll: ({ input, entries, memory }) => {
        set({ entries, memory, past: [], future: [], browsing: null })
        get().setInput(input, undefined, false)
      },
    }),
    { name: 'oc-calculator', storage, version: 1, partialize: (s) => ({ input: s.input, entries: s.entries, memory: s.memory }) },
  ),
)

interface Ans { value: Value; exact: Exact | null }

export function valueOf(line: LineResult | undefined): Ans | null {
  const o = line?.outcome
  if (o?.kind === 'value' || o?.kind === 'assign') return { value: o.value, exact: o.exact }
  // A solved equation hands on its first root.
  if (o?.kind === 'equation' && o.result.solutions.length) return o.result.solutions[0]
  return null
}

const ansFor = (e: Pick<Entry, 'ansRef' | 'ansValue'>, results: Map<string, LineResult>): Ans | null =>
  e.ansValue !== undefined ? { value: e.ansValue, exact: null } : e.ansRef ? valueOf(results.get(e.ansRef)) : null

const withAns = (env: Env, ans: Ans | null): Env =>
  ans ? { ...env, vars: { ...env.vars, Ans: ans.value }, exact: ans.exact ? { ...env.exact, Ans: ans.exact } : env.exact } : env

const memo = new Map<string, { sig: string; line: LineResult }>()

/**
 * Re-evaluates the tape top to bottom so edits flow into everything that used Ans or
 * a changed variable. A line is recomputed only if something it reads has changed.
 */
export function evaluateHistory(entries: Entry[], env: Env): Map<string, LineResult> {
  const out = new Map<string, LineResult>()
  const names = [...Object.keys(env.vars), ...Object.keys(env.broken)].join()
  for (const e of entries) {
    const scoped = withAns(env, ansFor(e, out))
    const hit = memo.get(e.id)
    const reads = hit?.line.src === e.src ? hit.line.uses.map((u) => `${u}=${JSON.stringify(scoped.vars[u]) ?? scoped.broken[u]?.code ?? ''}`).join() : null
    const sig = `${e.src}|${env.angle}|${env.complex}|${names}|${reads}`
    if (hit && hit.sig === sig) { out.set(e.id, hit.line); continue }
    const line = evaluateLine(e.src, scoped)
    const fresh = line.uses.map((u) => `${u}=${JSON.stringify(scoped.vars[u]) ?? scoped.broken[u]?.code ?? ''}`).join()
    memo.set(e.id, { sig: `${e.src}|${env.angle}|${env.complex}|${names}|${fresh}`, line })
    out.set(e.id, line)
  }
  if (memo.size > entries.length * 2 + 50) for (const k of memo.keys()) if (!out.has(k)) memo.delete(k)
  return out
}

export function useHistoryResults(): Map<string, LineResult> {
  const entries = useCalc((s) => s.entries)
  const { env } = useEnv()
  return useMemo(() => evaluateHistory(entries, env), [entries, env])
}

/** The current input evaluated live, with Ans pointing at the latest entry. */
export function useLiveResult(): { line: LineResult; env: Env } {
  const input = useCalc((s) => s.input)
  const entries = useCalc((s) => s.entries)
  const results = useHistoryResults()
  const { env } = useEnv()
  return useMemo(() => {
    const scoped = withAns(env, valueOf(results.get(entries[entries.length - 1]?.id ?? '')))
    return { line: evaluateLine(input, scoped), env: scoped }
  }, [input, entries, results, env])
}
