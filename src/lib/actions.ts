import type { Formula } from '@/data/bagrutFormulas'
import { formulaTemplate } from '@/data/bagrutFormulas'
import type { FixAction } from '@/engine/errors'
import { DICTS, type Dict } from '@/i18n'
import { useCalc } from '@/store/calculator'
import { useGraph } from '@/store/graph'
import { useSettings, type Mode } from '@/store/settings'
import { cleanBounds, cleanItems } from '@/store/clean'
import { onStorageFull } from '@/store/persist'
import { decodeGraph, encodeGraph } from '@/store/share'
import { syncTabs } from '@/store/sync'
import { useUi } from '@/store/ui'
import { defaultSlider, useVars } from '@/store/variables'
import { hasErrors, parse } from '@/engine/parser'
import { closeAll } from './back'
import { native, NATIVE } from './platform'

/** Things several panels can do; kept together so buttons, shortcuts and the palette stay in step. */

export const canSplit = (): boolean => window.matchMedia('(min-width: 1100px) and (min-height: 521px)').matches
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

/** A short message in the person's language. */
export const say = (pick: (t: Dict) => string) => useUi.getState().notify(pick(DICTS[useSettings.getState().lang]))

export async function copy(text: string, message?: string): Promise<void> {
  let done = true
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    // Clipboard API is blocked on plain http and in some embeds; fall back to a selection.
    const before = document.activeElement as HTMLElement | null
    const el = document.createElement('textarea')
    el.value = text
    el.readOnly = true
    el.style.cssText = 'position:fixed;opacity:0'
    // Behind an open modal dialog nothing can be selected.
    ;(document.querySelector('dialog[open]') ?? document.body).append(el)
    el.select()
    try { done = document.execCommand('copy') } catch { done = false }
    el.remove()
    before?.focus?.()
  }
  say((t) => (done ? message ?? t.common.copied : t.common.failed))
}

/** A name every file system takes: no separators or control characters, and short enough in any alphabet. */
export function fileName(name: string): string {
  const dot = /\.[a-z0-9]{1,5}$/i.exec(name)?.[0] ?? ''
  // eslint-disable-next-line no-control-regex -- control characters are exactly what has to go
  const base = name.slice(0, name.length - dot.length).replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, '-').replace(/^[\s.]+|[\s.]+$/g, '')
  return `${[...base].slice(0, 60).join('').trim() || 'file'}${dot}`
}

/** Resolves to false when nothing was saved, because the person cancelled or it failed. */
export async function download(title: string, data: Blob | string, type = 'text/plain'): Promise<boolean> {
  const name = fileName(title)
  if (NATIVE) return onDevice(async (n) => {
    const saved = await n.saveFile(name, data)
    if (saved) say((t) => t.common.saved)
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
    say((t) => t.common.failed)
    return false
  }
}

export function shareGraph(): void {
  const hash = encodeGraph()
  const t = DICTS[useSettings.getState().lang]
  if (NATIVE) { void onDevice(async (n) => { await n.shareText(`${n.LINK}${hash}`, t.graph.shareLink); return true }); return }
  // Kept out of the address bar: there, a reload would bring this version back over later work.
  void copy(location.href.split('#')[0] + hash, t.graph.shared)
}

/** Runs once at the start: opens a graph from the address bar, now or whenever one is pasted there. */
export function loadSharedGraph(): void {
  const open = () => {
    if (!location.hash.startsWith('#g=')) return
    openLink(location.hash)
    // Cleared so a reload keeps later edits.
    history.replaceState(null, '', location.pathname + location.search)
  }
  open()
  window.addEventListener('hashchange', open)
  syncTabs()
  onStorageFull(() => say((t) => t.common.storageFull))
}

/** A link followed from outside: nothing may stay open over the graph it shows, and a damaged one is reported. */
export function openLink(link: string): void {
  if (openSharedGraph(link)) closeAll()
  else if (link.includes('#g=')) say((t) => t.common.badLink)
}

/** Opens a share link, from the website or the Android app. False if the text is not one. */
export function openSharedGraph(link: string): boolean {
  const d = decodeGraph(link.slice(Math.max(0, link.indexOf('#'))).trim())
  if (!d) return false
  const g = useGraph.getState()
  // One undo brings back the graph that was here, and the variables the link is about to change.
  g.checkpoint({ vars: true })
  const vars = useVars.getState()
  // Shared values join the visitor's own variables instead of wiping them.
  for (const v of d.vars) { vars.setVar(v.name, v.expr); vars.setSlider(v.name, v.slider) }
  useSettings.getState().set({ angle: d.angle, mode: 'graphing', onboarded: true })
  useGraph.setState({ items: cleanItems(d.items), selected: null })
  g.setStats({ mode: 'off' })
  const bounds = cleanBounds(d.bounds)
  if (bounds) {
    // A graph that is not on screen yet has no size to fit to, so the view waits for one.
    if (!document.querySelector('canvas[role="application"]')) useGraph.setState({ size: { w: 0, h: 0 } })
    g.fit(...bounds)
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
