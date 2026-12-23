import type { AngleMode } from '@/engine/exact'
import type { VarDef } from '@/engine/variables'
import { HOME, useGraph, type GraphItem } from './graph'
import { useSettings } from './settings'
import { useVars } from './variables'
import { cleanItems, cleanVars } from './workspaces'

interface Shared { e: Partial<GraphItem>[]; v: VarDef[]; b: [number, number, number, number]; a: AngleMode }

const toBase64Url = (s: string): string => {
  let bin = ''
  for (const byte of new TextEncoder().encode(s)) bin += String.fromCharCode(byte)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const fromBase64Url = (s: string): string =>
  new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))

/** Equations, variables and viewport bounds, packed into the URL hash. Nothing leaves the browser. */
export function encodeGraph(): string {
  const { items, size, before, stats, view: now } = useGraph.getState()
  // While a distribution is on screen, the equations' own view is the one put aside.
  const view = stats.mode === 'off' ? now : (before?.view ?? HOME)
  const [w, h] = [(size.w || 800) / 2, (size.h || 500) / 2]
  const data: Shared = {
    e: items,
    v: useVars.getState().defs,
    b: [view.cx - w * view.ux, view.cx + w * view.ux, view.cy - h * view.uy, view.cy + h * view.uy],
    a: useSettings.getState().angle,
  }
  return `#g=${toBase64Url(JSON.stringify(data))}`
}

export function decodeGraph(hash: string): { items: GraphItem[]; vars: VarDef[]; bounds: [number, number, number, number] | null; angle: AngleMode } | null {
  const m = /^#g=([A-Za-z0-9_-]+)$/.exec(hash)
  if (!m || m[1].length > 60_000) return null
  try {
    const d = JSON.parse(fromBase64Url(m[1])) as Record<string, unknown>
    const b = d.b
    const bounds = Array.isArray(b) && b.length === 4 && b.every((x) => typeof x === 'number' && Number.isFinite(x)) && b[1] > b[0] && b[3] > b[2] ? (b as [number, number, number, number]) : null
    return { items: cleanItems(d.e), vars: cleanVars(d.v), bounds, angle: d.a === 'DEG' || d.a === 'GRAD' ? d.a : 'RAD' }
  } catch {
    return null
  }
}
