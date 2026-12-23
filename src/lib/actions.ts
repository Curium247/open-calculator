import type { Formula } from '@/data/bagrutFormulas'
import { formulaTemplate } from '@/data/bagrutFormulas'
import type { FixAction } from '@/engine/errors'
import { DICTS } from '@/i18n'
import { useCalc } from '@/store/calculator'
import { useGraph } from '@/store/graph'
import { useSettings, type Mode } from '@/store/settings'
import { decodeGraph, encodeGraph } from '@/store/share'
import { useUi } from '@/store/ui'
import { defaultSlider, useVars } from '@/store/variables'
import { hasErrors, parse } from '@/engine/parser'

/** Things several panels can do; kept together so buttons, shortcuts and the palette stay in step. */

export const canSplit = (): boolean => window.matchMedia('(min-width: 1100px)').matches
export const setMode = (mode: Mode) => useSettings.getState().set({ mode })
/** Shows the graph without closing the calculator when both already fit. */
const showGraph = () => { if (useSettings.getState().mode === 'standard') setMode('graphing') }
const showCalculator = () => { if (useSettings.getState().mode === 'graphing') setMode('standard') }
export const toggleMode = () => setMode(useSettings.getState().mode === 'graphing' ? 'standard' : 'graphing')
export const toggleSplit = () => setMode(useSettings.getState().mode === 'split' ? 'standard' : 'split')

export function plot(src: string): void {
  const s = src.trim()
  if (!s) return
  const g = useGraph.getState()
  const same = g.items.find((i) => i.src === s)
  if (same) { g.update(same.id, { visible: true }); g.select(same.id) } else g.add(s)
  g.setStats({ mode: 'off' })
  showGraph()
}

export function inspect(src: string): void {
  useCalc.getState().setInput(src)
  showCalculator()
}

export function insertTemplate(f: Formula): void {
  if (f.category === 'complex') useSettings.getState().set({ complex: true })
  useCalc.getState().setInput(formulaTemplate(f))
  showCalculator()
  const t = DICTS[useSettings.getState().lang]
  if (/\{/.test(formulaTemplate(f))) useUi.getState().notify(t.formulas.inserted)
}

export function graphFormula(f: Formula): void {
  if (!f.graph) return
  useGraph.getState().loadPreset(f.graph)
  showGraph()
}

/** Applies a one-click repair from the error helper. */
export function applyFix(a: FixAction, src: string, write: (src: string) => void): void {
  switch (a.type) {
    case 'replace': write(src.slice(0, a.start) + a.text + src.slice(a.end)); break
    case 'define': useVars.getState().setVar(a.name, '1', defaultSlider(1)); break
    case 'complex': useSettings.getState().set({ complex: true }); break
    case 'angle': useSettings.getState().set({ angle: a.mode }); break
  }
}

export async function copy(text: string, message?: string): Promise<void> {
  const t = DICTS[useSettings.getState().lang]
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    // Clipboard API is blocked on plain http and in some embeds; fall back to a selection.
    const el = document.createElement('textarea')
    el.value = text
    el.style.cssText = 'position:fixed;opacity:0'
    document.body.append(el)
    el.select()
    document.execCommand('copy')
    el.remove()
  }
  useUi.getState().notify(message ?? t.common.copied)
}

export function download(name: string, data: Blob | string, type = 'text/plain'): void {
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type: `${type};charset=utf-8` }) : data)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function shareGraph(): void {
  const hash = encodeGraph()
  history.replaceState(null, '', hash)
  void copy(location.href, DICTS[useSettings.getState().lang].graph.shared)
}

/** Opens a graph from the address bar, then clears it so a reload keeps later edits. */
export function loadSharedGraph(): void {
  const d = decodeGraph(location.hash)
  if (!d) return
  const vars = useVars.getState()
  // Shared values join the visitor's own variables instead of wiping them.
  for (const v of d.vars) { vars.setVar(v.name, v.expr); vars.setSlider(v.name, v.slider) }
  const g = useGraph.getState()
  g.checkpoint()
  useSettings.getState().set({ angle: d.angle, mode: 'graphing', onboarded: true })
  g.replaceAll({ items: d.items, view: g.view })
  if (d.bounds) useGraph.setState({ pendingFit: d.bounds, size: { w: 0, h: 0 } })
  history.replaceState(null, '', location.pathname + location.search)
}

/** Whether a line is worth offering to plot. */
export function plottable(src: string): boolean {
  const p = parse(src)
  if (!p.node || hasErrors(p.diagnostics)) return false
  const names = new Set<string>()
  const visit = (n: unknown): void => {
    if (!n || typeof n !== 'object') return
    const o = n as Record<string, unknown>
    if (o.type === 'var') names.add(o.name as string)
    if (o.type === 'slot') names.add('{}')
    for (const v of Object.values(o)) if (Array.isArray(v)) v.forEach(visit); else visit(v)
  }
  visit(p.node)
  if (names.has('{}')) return false
  if (p.node.type === 'tuple' || p.node.type === 'list') return true
  if (p.node.type === 'call' && ['deriv', 'int', 'sum', 'prod', 'lim'].includes(p.node.fn)) return false
  return ['x', 'y', 'θ', 't'].some((v) => names.has(v))
}
