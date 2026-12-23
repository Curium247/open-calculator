import katex from 'katex'
import type { Level } from '@/data/bagrutFormulas/types'
import { evaluateLine } from '@/engine/calc'
import type { Value } from '@/engine/evaluate'
import { toLatex } from '@/engine/latex'
import { freeVars } from '@/engine/names'
import { parse } from '@/engine/parser'
import { checkName, type VarDef } from '@/engine/variables'
import { THEMES } from '@/themes'
import type { Entry } from './calculator'
import type { CustomFormula } from './formulas'
import type { GraphItem, StatsState, View } from './graph'
import type { Settings } from './settings'
import type { GraphOptions, Snapshot, Workspace } from './workspaces'

/**
 * Saved state, imported files and links can be damaged, hostile or from another version.
 * Everything is rebuilt field by field: what is missing or wrong falls back to a default,
 * so the app always starts and the good parts survive.
 *
 * `own` is for what this app saved itself: it is kept at any length, while files and links have limits.
 */

export type Obj = Record<string, unknown>
export const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x)
const list = (x: unknown): Obj[] => (Array.isArray(x) ? x.filter(isObj) : [])
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const num = (x: unknown, or: number): number => (isNum(x) ? x : or)
const pair = (x: unknown): [number, number] | null => (Array.isArray(x) && x.length === 2 && x.every(isNum) ? [x[0], x[1]] : null)
const name = (x: unknown, own: boolean, max = 80): string => (typeof x !== 'string' ? '' : own ? x : [...x.slice(0, max * 2)].slice(0, max).join(''))
const tested = new Map<string, boolean>()
/**
 * Thousands of nested operations overflow the stack. On screen that would close the app, again at every start,
 * so a long line is worked out and typeset here first, with less room than it will have there.
 */
function bearable(src: string): boolean {
  if (src.length <= 500) return true
  const known = tested.get(src)
  if (known !== undefined) return known
  const attempt = (deeper: number): void => {
    if (deeper) { attempt(deeper - 1); return }
    const { node } = parse(src)
    if (!node) return
    const vars = Object.fromEntries([...freeVars(node)].map((v) => [v, 1]))
    evaluateLine(src, { vars, broken: {}, exact: {}, angle: 'RAD', complex: false })
    katex.renderToString(toLatex(node), { throwOnError: false })
  }
  let ok = true
  try { attempt(200) } catch { ok = false }
  if (tested.size > 200) tested.clear()
  tested.set(src, ok)
  return ok
}
/** Half an expression means something else, so one that will not do is dropped, not cut. */
const expr = (x: unknown, own: boolean): string => (typeof x === 'string' && (own || x.length <= 4000) && bearable(x) ? x : '')
/** Keeps only the listed fields that hold what they should; the rest keep their defaults. */
const pick = <T>(o: Obj, tests: { [K in keyof T]: (v: unknown) => boolean }): Partial<T> =>
  Object.fromEntries(Object.entries(tests).filter(([k, ok]) => k in o && (ok as (v: unknown) => boolean)(o[k])).map(([k]) => [k, o[k]])) as Partial<T>
const bool = (v: unknown) => typeof v === 'boolean'
const oneOf = (...all: unknown[]) => (v: unknown) => all.includes(v)
const within = (lo: number, hi: number) => (v: unknown) => isNum(v) && v >= lo && v <= hi

let made = 0
export const uid = (): string => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4) + (made++ % 36).toString(36)
/** Lines are looked up by id, so two may not share one. */
const unique = (own: boolean) => {
  const seen = new Set<string>()
  return (x: unknown): string => {
    const id = typeof x === 'string' && x && (own || x.length <= 80) && !seen.has(x) ? x : uid()
    seen.add(id)
    return id
  }
}

export const cleanSettings = (x: Obj): Partial<Settings> => pick<Settings>(x, {
  lang: oneOf('en', 'he'), mode: oneOf('standard', 'graphing', 'split'), theme: oneOf(...THEMES.map((t) => t.id)),
  accent: (v) => v === null || (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)),
  density: oneOf('compact', 'comfortable', 'spacious'), surface: oneOf('crisp', 'soft', 'glass'), mathSize: within(0.5, 3), uiScale: within(0.5, 2),
  keypad: oneOf('full', 'minimal'), hand: oneOf('right', 'left'), motion: oneOf('system', 'off'), sound: bool, angle: oneOf('DEG', 'RAD', 'GRAD'),
  digits: (v) => Number.isInteger(v) && within(1, 15)(v), exact: bool, complex: bool, polar: bool, onboarded: bool,
})

function cleanValue(x: unknown): Value | undefined {
  if (isNum(x)) return x
  if (!isObj(x)) return undefined
  if (isNum(x.re) && isNum(x.im)) return { re: x.re, im: x.im }
  const rows = x.rows
  if (!Array.isArray(rows) || !rows.length || rows.length > 20) return undefined
  const wide = Array.isArray(rows[0]) ? rows[0].length : 0
  return wide && wide <= 20 && rows.every((r) => Array.isArray(r) && r.length === wide && r.every(isNum)) ? { rows: rows.map((r) => [...r]) } : undefined
}

export function cleanCalc(x: unknown, own = false): Snapshot['calc'] {
  const c = isObj(x) ? x : {}
  const id = unique(own)
  const entries = list(c.entries).slice(own ? 0 : -1000).flatMap((e): Entry[] => {
    const src = expr(e.src, own)
    if (!src.trim()) return []
    const ansValue = cleanValue(e.ansValue)
    // A date outside what Date can hold would throw when shown.
    return [{ id: id(e.id), src, at: within(0, 8e15)(e.at) ? (e.at as number) : 0, pinned: e.pinned === true, ansRef: typeof e.ansRef === 'string' ? e.ansRef : null, ...(ansValue === undefined ? {} : { ansValue }) }]
  })
  return { input: expr(c.input, own), entries, memory: isNum(c.memory) ? c.memory : null }
}

/** Names this app has already accepted are not judged again. */
export function cleanVars(x: unknown, own = false): VarDef[] {
  const seen: string[] = []
  return list(x).slice(0, own ? undefined : 500).flatMap((v): VarDef[] => {
    const n = name(v.name, own, 40)
    if (own ? !n || n === '__proto__' || seen.includes(n) : checkName(n, seen)) return []
    seen.push(n)
    const s = isObj(v.slider) ? { min: num(v.slider.min, -10), max: num(v.slider.max, 10), step: num(v.slider.step, 0.1) } : undefined
    return [{ name: n, expr: expr(v.expr, own), slider: s && s.max > s.min && Number.isFinite(s.max - s.min) && s.step > 0 ? s : undefined }]
  })
}

export function cleanItems(x: unknown, own = false): GraphItem[] {
  const id = unique(own)
  return list(x).slice(0, own ? undefined : 300).map((i): GraphItem => {
    const b = isObj(i.between) ? i.between : null
    return {
      id: id(i.id), src: expr(i.src, own), color: Math.abs(Math.trunc(num(i.color, 0))) % 8, visible: i.visible !== false, derivative: i.derivative === true,
      tangent: isNum(i.tangent) ? i.tangent : null, integral: pair(i.integral),
      between: b ? { id: name(b.id, own), a: num(b.a, 0), b: num(b.b, 1) } : null,
    }
  })
}

const UNIT = 1 / 40
/** Numbers this far out are too coarse to tell neighbouring grid lines apart, and drawing them would never end. */
const FAR = 1e12
const scale = (u: unknown, at: number): number => Math.min(1e8, Math.max(1e-9, Math.abs(at) / FAR, Math.abs(num(u, UNIT)) || UNIT))
export function cleanView(x: unknown): View {
  const v = isObj(x) ? x : {}
  const [cx, cy] = [v.cx, v.cy].map((c) => (within(-1e15, 1e15)(c) ? (c as number) : 0))
  return { cx, cy, ux: scale(v.ux, cx), uy: scale(v.uy, cy) }
}
export type Bounds = [number, number, number, number]
/** The part of the plane a link asks for, or null if it cannot be drawn. */
export function cleanBounds(b: Bounds | null): Bounds | null {
  const ok = (lo: number, hi: number) => hi - lo > Math.max(1e-6, Math.max(Math.abs(lo), Math.abs(hi)) * 1e-9) && hi - lo < 1e10
  return b && ok(b[0], b[1]) && ok(b[2], b[3]) ? b : null
}

const cleanStats = (x: Obj): Partial<StatsState> => pick<StatsState>(x, {
  mode: oneOf('off', 'normal', 'binomial'), mu: isNum, sigma: (v) => isNum(v) && v > 0, lo: isNum, hi: isNum,
  n: (v) => Number.isInteger(v) && within(1, 200)(v), p: within(0, 1), kLo: Number.isInteger as (v: unknown) => boolean, kHi: Number.isInteger as (v: unknown) => boolean,
})
const STATS: StatsState = { mode: 'off', mu: 0, sigma: 1, lo: -1, hi: 1, n: 10, p: 0.5, kLo: 4, kHi: 6 }
export const cleanOptions = (g: Obj): Partial<GraphOptions> => ({
  ...pick<Omit<GraphOptions, 'stats'>>(g, { lockAspect: bool, piTicks: bool, grid: bool, features: bool }),
  ...(isObj(g.stats) ? { stats: { ...STATS, ...cleanStats(g.stats) } } : {}),
})

export function cleanSnapshot(x: Obj, own = false): Snapshot {
  const g = isObj(x.graph) ? x.graph : {}
  const { lockAspect, piTicks, stats } = cleanOptions(g)
  const units = isObj(x.units) ? cleanSettings(x.units) : {}
  return {
    calc: cleanCalc(x.calc, own),
    vars: cleanVars(x.vars, own),
    graph: { items: cleanItems(g.items, own), view: cleanView(g.view), ...(lockAspect === undefined ? {} : { lockAspect }), ...(piTicks === undefined ? {} : { piTicks }), ...(stats ? { stats } : {}) },
    ...(units.angle && units.complex !== undefined ? { units: { angle: units.angle, complex: units.complex } } : {}),
  }
}

function cleanWorkspaces(x: Obj): { list: Workspace[]; current: string } {
  const id = unique(true)
  const all = list(x.list).map((w): Workspace => ({ id: id(w.id), name: name(w.name, true), savedAt: num(w.savedAt, 0), data: cleanSnapshot(isObj(w.data) ? w.data : {}, true) }))
  const current = typeof x.current === 'string' && x.current ? x.current : 'main'
  // What is on screen belongs to the current workspace. Without a place of its own it would overwrite another one.
  if (!all.some((w) => w.id === current)) all.unshift({ id: current, name: '', savedAt: 0, data: cleanSnapshot({}) })
  return { list: all, current }
}

const LEVELS: Level[] = ['3', '4', '5', 'ext']
function cleanFormulas(x: Obj): { custom: CustomFormula[] } {
  const id = unique(true)
  return {
    custom: list(x.custom).filter((f) => expr(f.equation, true)).map((f) => ({
      id: id(f.id), title: name(f.title, true), note: name(f.note, true), equation: expr(f.equation, true),
      levels: LEVELS.filter((l) => Array.isArray(f.levels) && f.levels.includes(l)), tags: Array.isArray(f.tags) ? f.tags.filter((t) => typeof t === 'string') : [],
    })),
  }
}

/** One cleaner per key in local storage. */
export const CLEAN: Record<string, (x: Obj) => Obj> = {
  'oc-settings': (x) => cleanSettings(x) as Obj,
  'oc-calculator': (x) => cleanCalc(x, true) as unknown as Obj,
  'oc-variables': (x) => ({ defs: cleanVars(x.defs, true) }),
  'oc-graph': (x) => ({ items: cleanItems(x.items, true), view: cleanView(x.view), ...cleanOptions(x) }),
  'oc-workspaces': (x) => cleanWorkspaces(x) as unknown as Obj,
  'oc-formulas': cleanFormulas,
}
