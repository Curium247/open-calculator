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
import { native, NATIVE } from './platform'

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

/** Resolves to false when nothing was saved, because the person cancelled or it failed. */
export async function download(name: string, data: Blob | string, type = 'text/plain'): Promise<boolean> {
  if (NATIVE) return onDevice(async (n) => {
    const saved = await n.saveFile(name, data)
    if (saved) useUi.getState().notify(DICTS[useSettings.getState().lang].common.saved)
    return saved
  })
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type: `${type};charset=utf-8` }) : data)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}

/** Runs something from the Android bridge and says so if the system refuses. */
export async function onDevice(run: (n: typeof import('./native')) => Promise<boolean>): Promise<boolean> {
  try {
    return await run(await native())
  } catch {
    useUi.getState().notify(DICTS[useSettings.getState().lang].common.failed)
    return false
  }
}

export function shareGraph(): void {
  const hash = encodeGraph()
  const t = DICTS[useSettings.getState().lang]
  if (NATIVE) { void onDevice(async (n) => { await n.shareText(`${n.LINK}${hash}`, t.graph.shareLink); return true }); return }
  history.replaceState(null, '', hash)
  void copy(location.href, t.graph.shared)
}

/** Opens a graph from the address bar, then clears it so a reload keeps later edits. */
export function loadSharedGraph(): void {
  if (openSharedGraph(location.hash)) history.replaceState(null, '', location.pathname + location.search)
}

/** Opens a share link, from the website or the Android app. False if the text is not one. */
export function openSharedGraph(link: string): boolean {
  const d = decodeGraph(link.slice(Math.max(0, link.indexOf('#'))).trim())
  if (!d) return false
  const vars = useVars.getState()
  // Shared values join the visitor's own variables instead of wiping them.
  for (const v of d.vars) { vars.setVar(v.name, v.expr); vars.setSlider(v.name, v.slider) }
  const g = useGraph.getState()
  g.checkpoint()
  useSettings.getState().set({ angle: d.angle, mode: 'graphing', onboarded: true })
  g.replaceAll({ items: d.items, view: g.view })
  if (d.bounds) {
    // A graph that is not on screen yet has no size to fit to, so the view waits for one.
    if (!document.querySelector('canvas[role="application"]')) useGraph.setState({ size: { w: 0, h: 0 } })
    g.fit(...d.bounds)
  }
  return true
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
