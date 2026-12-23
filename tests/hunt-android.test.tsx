// @vitest-environment jsdom
import { act, render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '@/App'
import { copy, loadSharedGraph, openSharedGraph, shareGraph } from '@/lib/actions'
import { evaluateHistory, useCalc } from '@/store/calculator'
import { HOME, STATS_DEFAULT, useGraph } from '@/store/graph'
import { useSettings } from '@/store/settings'
import { encodeGraph } from '@/store/share'
import { useUi } from '@/store/ui'
import { animateSliders, currentEnv, numText, useVars } from '@/store/variables'
import { exportJson, parseWorkspace, useWorkspaces } from '@/store/workspaces'

// jsdom has no layout: enough of a stand-in for the graph canvas to mount.
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })

const type = (s: string) => { useCalc.getState().setInput(s); useCalc.getState().commit() }
const entry = (src: string) => useCalc.getState().entries.find((e) => e.src === src)!
const answers = () => { const { entries } = useCalc.getState(); const r = evaluateHistory(entries, currentEnv().env); return entries.map((e) => { const o = r.get(e.id)!.outcome; return o.kind === 'value' || o.kind === 'assign' ? o.value : o.kind }) }
const sources = () => useGraph.getState().items.map((i) => i.src)
const packed = (o: object) => `#g=${btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`
const tick = (ms: number) => new Promise((r) => setTimeout(r, ms))

beforeEach(() => {
  act(() => {
    useCalc.getState().replaceAll({ input: '', entries: [], memory: null })
    useVars.getState().replaceAll([])
    useGraph.getState().replaceAll({ items: [], view: HOME })
    useGraph.setState({ stats: STATS_DEFAULT, lockAspect: true, piTicks: false, size: { w: 0, h: 0 }, pendingFit: null })
    useSettings.getState().set({ angle: 'DEG', complex: false, mode: 'standard', lang: 'en' })
    useUi.setState({ toast: null, panel: null })
  })
})

describe('Ans', () => {
  it('survives when the history limit drops the line it came from', () => {
    type('1'); for (let i = 0; i < 205; i++) type('Ans + 1')
    const a = answers()
    expect(a).toHaveLength(200)
    expect(a.at(-1)).toBe(206)
    expect(a[0]).toBe(7)
  })
  it('survives clearing the history around a pinned line', () => {
    type('10'); type('Ans / 4'); useCalc.getState().togglePin(entry('Ans / 4').id); useCalc.getState().clearHistory()
    expect(answers()).toEqual([2.5])
  })
  it('stays a matrix or a complex number when its line is deleted', () => {
    useSettings.getState().set({ complex: true })
    type('[1,2;3,4]'); type('Ans * 2'); type('sqrt(-4)'); type('Ans * 3')
    useCalc.getState().removeEntry(entry('[1,2;3,4]').id); useCalc.getState().removeEntry(entry('sqrt(-4)').id)
    expect(answers()[0]).toEqual({ rows: [[2, 4], [6, 8]] })
    expect(answers()[1]).toMatchObject({ im: 6 })
  })
  it('can be stored in a variable, keeping its value', () => {
    type('10'); type('a = Ans * 2'); type('99')
    expect(currentEnv().env.vars.a).toBe(20)
    type('2/7'); type('b = Ans'); expect(currentEnv().env.vars.b).toBe(2 / 7)
    type('sqrt(12)/5'); type('c = Ans'); expect(currentEnv().env.vars.c).toBeCloseTo(Math.sqrt(12) / 5, 14)
    type('[1,2;3,4]'); type('M = Ans'); expect(currentEnv().env.vars.M).toEqual({ rows: [[1, 2], [3, 4]] })
    type('sin(1)*10^(-9)'); const v = answers().at(-1); type('d = Ans'); expect(currentEnv().env.vars.d).toBeCloseTo(v as number, 22)
    useSettings.getState().set({ complex: true })
    type('3-4i'); type('z = Ans'); expect(currentEnv().env.vars.z).toMatchObject({ re: 3, im: -4 })
  })
  it('reaches a variable when an old line is edited to use it', () => {
    type('10'); type('a = 5'); useCalc.getState().editEntry(entry('a = 5').id, 'a = Ans + 1')
    expect(currentEnv().env.vars.a).toBe(11)
  })
})

describe('editing and settings', () => {
  it.each([['2xsin(', '2x'], ['xln(', 'x'], ['sqrt(', ''], ['3+asin(', '3+'], ['xy(', 'xy'], ['2{}', '2'], ['2(', '2']])('backspace in %j leaves %j', (from, to) => {
    useCalc.getState().setInput(from); useCalc.getState().backspace()
    expect(useCalc.getState().input).toBe(to)
  })
  it('keeps maths settings when the appearance is reset', () => {
    useSettings.getState().set({ digits: 5, exact: false, polar: true, theme: 'nord' }); useSettings.getState().resetAppearance()
    expect(useSettings.getState()).toMatchObject({ digits: 5, exact: false, polar: true, theme: 'light' })
    useSettings.getState().set({ digits: 10, exact: true, polar: false })
  })
})

describe('variables', () => {
  it.each([1.5e-7, -2e-9, 1e21, -3.25e30, 0, 12.5, 1 / 3])('writes %d so that it reads back', (v) => {
    useVars.getState().setVar('q', numText(v))
    const back = currentEnv().env.vars.q as number
    expect(Math.abs(back - v)).toBeLessThanOrEqual(Math.abs(v) * 1e-9)
  })
  it('animates a slider with a short track', () => {
    useVars.getState().setVar('q', '0', { min: 0, max: 0.01, step: 0.001 }); useVars.getState().togglePlay('q')
    for (let i = 0; i < 180; i++) animateSliders(1 / 60)
    expect(Number(useVars.getState().defs[0].expr)).toBeCloseTo(0.005, 4)
  })
})

describe('share links', () => {
  it('can be undone', () => {
    useGraph.getState().add('y = x'); const link = encodeGraph()
    useGraph.getState().clear(); useGraph.getState().add('y = 5x')
    openSharedGraph(link)
    expect(sources()).toEqual(['y = x'])
    useGraph.getState().undo()
    expect(sources()).toEqual(['y = 5x'])
  })
  it('show their equations even while a distribution was on screen', () => {
    useGraph.getState().add('y = x'); const link = encodeGraph()
    useGraph.getState().setStats({ mode: 'normal' }); openSharedGraph(link)
    expect(useGraph.getState().stats.mode).toBe('off')
  })
  it('cannot ask for a view that takes forever to draw', () => {
    for (const b of [[-1.7e308, 1.7e308, -5, 5], [1e20, 1e20 + 1e5, 0, 1], [0, 1e-300, 0, 1e-300], [1e10, 1e10 + 1e-5, 0, 1]]) {
      useGraph.setState({ view: HOME })
      openSharedGraph(packed({ e: [], v: [], b, a: 'RAD' })); useGraph.getState().setSize(400, 400)
      const { cx, cy, ux, uy } = useGraph.getState().view
      for (const n of [cx, cy, ux, uy]) expect(Number.isFinite(n)).toBe(true)
      expect(Math.max(Math.abs(cx), Math.abs(cy)) / Math.min(ux, uy)).toBeLessThan(1e13)
      useGraph.getState().setSize(0, 0)
    }
  })
  it('never give two equations one id', () => {
    openSharedGraph(packed({ e: [{ src: 'y=1', id: 'a' }, { src: 'y=2', id: 'a' }], v: [], a: 'RAD' }))
    expect(new Set(useGraph.getState().items.map((i) => i.id)).size).toBe(2)
  })
  it('stay out of the address bar, where a reload would undo later work', async () => {
    const write = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true })
    useGraph.getState().add('y = x'); shareGraph()
    expect(location.hash).toBe('')
    await vi.waitFor(() => expect(write).toHaveBeenCalledWith(expect.stringMatching(/^http:\/\/.+\/#g=/)))
    Reflect.deleteProperty(navigator, 'clipboard')
  })
  it('open when pasted into the address bar of a tab that is already open', async () => {
    useGraph.getState().add('y = 2^x'); const link = encodeGraph(); useGraph.getState().clear()
    loadSharedGraph()
    location.hash = link
    await vi.waitFor(() => expect(sources()).toEqual(['y = 2^x']))
    expect(location.hash).toBe('')
  })
})

describe('copying', () => {
  it('does not claim success when the browser refused', async () => {
    document.execCommand = () => false
    await copy('x')
    expect(useUi.getState().toast?.text).toMatch(/did not work/)
    document.execCommand = () => true
    await copy('x')
    expect(useUi.getState().toast?.text).toBe('Copied')
  })
})

describe('workspaces', () => {
  it('come back from a file as they were', () => {
    useSettings.getState().set({ angle: 'RAD', complex: true })
    type('sin(1)'); useGraph.getState().add('y = sin(x)'); useGraph.getState().setOption({ lockAspect: false, piTicks: true })
    useGraph.getState().setView({ ux: 0.01, uy: 0.5 }); useGraph.getState().setStats({ mode: 'binomial', n: 20 })
    for (let i = 0; i < 80; i++) useGraph.getState().add(`y = ${i}`)
    const long = `y = ${Array.from({ length: 300 }, (_, i) => `${i}x`).join('+')}`; useGraph.getState().add(long)
    const { list, current } = useWorkspaces.getState()
    const before = { answers: answers(), graph: useGraph.getState() }
    const file = exportJson(list.find((w) => w.id === current)!)
    useWorkspaces.getState().create('Empty', false)
    expect(useGraph.getState()).toMatchObject({ lockAspect: true, piTicks: false, stats: { mode: 'off' } })
    useSettings.getState().set({ angle: 'DEG', complex: false })
    expect(useWorkspaces.getState().importJson(file)).toBe(true)
    expect(answers()).toEqual(before.answers)
    expect(useSettings.getState()).toMatchObject({ angle: 'RAD', complex: true })
    const { items, view, lockAspect, piTicks, stats } = useGraph.getState()
    expect({ items, view, lockAspect, piTicks, stats }).toEqual({ items: before.graph.items, view: before.graph.view, lockAspect: false, piTicks: true, stats: before.graph.stats })
  })
  it('open files from before angle and scales were saved', () => {
    const old = { app: 'open-calculator', version: 1, name: 'Old', data: { calc: { input: '', entries: [{ id: 'e', src: '1+1', at: 1, pinned: false, ansRef: null }], memory: 2 }, vars: [], graph: { items: [], view: { cx: 0, cy: 0, ux: 0.01, uy: 1 } } } }
    useGraph.getState().setStats({ mode: 'normal' })
    expect(useWorkspaces.getState().importJson(JSON.stringify(old))).toBe(true)
    expect(answers()).toEqual([2])
    expect(useGraph.getState()).toMatchObject({ lockAspect: false, stats: { mode: 'off' } })
  })
  it('refuse views and dates that would hang or break the page', () => {
    const w = parseWorkspace(JSON.stringify({ app: 'open-calculator', data: { calc: { entries: [{ id: 'a', src: '1', at: 1e300 }, { id: 'a', src: '2', at: 1 }] }, graph: { view: { cx: 1e14, cy: 0, ux: 1e-9, uy: 1e-9 } } } }))!
    expect(() => new Date(w.data.calc.entries[0].at).toISOString()).not.toThrow()
    expect(new Set(w.data.calc.entries.map((e) => e.id)).size).toBe(2)
    expect(w.data.graph.view.cx / w.data.graph.view.ux).toBeLessThan(1e13)
  })
})

describe('saved state', () => {
  const KEYS = ['oc-settings', 'oc-graph', 'oc-workspaces', 'oc-calculator', 'oc-formulas', 'oc-variables']
  /** Starts a second copy of the app on the given storage, as a restart would. */
  async function restart(saved: Record<string, unknown>) {
    await tick(450)
    localStorage.clear()
    for (const [k, v] of Object.entries(saved)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v))
    vi.resetModules()
    const React = await import('react')
    const { render: draw, cleanup } = await import('@testing-library/react')
    const { App: Fresh } = await import('@/App')
    const calc = await import('@/store/calculator'), graph = await import('@/store/graph'), work = await import('@/store/workspaces'), settings = await import('@/store/settings'), ui = await import('@/store/ui'), formulas = await import('@/store/formulas'), vars = await import('@/store/variables')
    /** The text on screen with each panel open in turn. */
    const show = async (panels: ('workspaces' | 'formulas' | 'settings')[]) => {
      settings.useSettings.getState().set({ mode: 'graphing' })
      draw(React.createElement(Fresh))
      const out: string[] = []
      for (const panel of panels) { React.act(() => ui.useUi.setState({ panel })); out.push(document.querySelector('aside')?.textContent ?? '') }
      cleanup()
      return out
    }
    return { show, calc: calc.useCalc.getState, graph: graph.useGraph.getState, work: work.useWorkspaces.getState, settings: settings.useSettings.getState, formulas: formulas.useFormulas.getState, vars: vars.useVars.getState }
  }
  const all = (state: unknown, version: unknown = 1) => Object.fromEntries(KEYS.map((k) => [k, { state, version }]))
  const wrong = Object.fromEntries(['lang', 'mode', 'theme', 'accent', 'density', 'surface', 'mathSize', 'uiScale', 'digits', 'angle', 'items', 'view', 'stats', 'list', 'current', 'entries', 'input', 'memory', 'custom', 'defs'].map((k) => [k, { odd: true }]))
  const nulls = Object.fromEntries(Object.keys(wrong).map((k) => [k, null]))
  const holes = { items: [null, 3, {}], view: {}, stats: {}, list: [null, {}, { id: 'a', data: null }], entries: [null, {}, { src: 5 }, { src: '1+1' }], custom: [null, {}, { equation: 'a = b' }], defs: [null, {}, { name: 'a' }, { name: 'a', expr: '1' }] }
  it.each<[string, Record<string, unknown>]>([
    ['not JSON', Object.fromEntries(KEYS.map((k) => [k, '{"state":{"li']))], ['wrong types', all(wrong)], ['nulls', all(nulls)], ['gaps', all(holes)],
    ['empty', { ...all({ list: [], items: [], entries: [], custom: [], defs: [] }), 'oc-settings': 'null', 'oc-variables': '[1]', 'oc-graph': { version: 1 } }],
  ])('starts when it is damaged: %s', async (_, saved) => {
    const app = await restart(saved)
    expect(app.work().list.length).toBeGreaterThan(0)
    for (const text of await app.show(['workspaces', 'formulas', 'settings'])) expect(text.length).toBeGreaterThan(50)
  })
  it('keeps the good parts, also when a newer version wrote it', async () => {
    const app = await restart({
      'oc-settings': { state: { lang: 'he', theme: 'neon', digits: 7, angle: 'RAD' }, version: 2 },
      'oc-calculator': { state: { input: '5', entries: [{ id: 'a', src: '1+1', at: 5, pinned: true, ansRef: null }, 7], memory: 'x' }, version: 2 },
      'oc-variables': { state: { defs: [{ name: 'a', expr: '3', slider: { min: 5, max: 1, step: 1 } }] }, version: 2 },
    })
    expect(app.settings()).toMatchObject({ lang: 'he', theme: 'light', digits: 7, angle: 'RAD' })
    expect(app.calc()).toMatchObject({ input: '5', memory: null, entries: [{ src: '1+1', pinned: true }] })
    expect(app.vars().defs).toEqual([{ name: 'a', expr: '3', slider: undefined }])
  })
  it('does not overwrite another workspace when the open one is missing from the list', async () => {
    const data = { calc: { input: 'keep me', entries: [], memory: null }, vars: [], graph: { items: [], view: HOME } }
    const app = await restart({ 'oc-workspaces': { state: { list: [{ id: 'b', name: 'B', savedAt: 1, data }], current: 'gone' }, version: 1 }, 'oc-calculator': { state: { input: 'on screen', entries: [], memory: null }, version: 1 } })
    app.work().switchTo('b')
    expect(app.calc().input).toBe('keep me')
    app.work().switchTo('gone')
    expect(app.calc().input).toBe('on screen')
  })
  it('says once when storage is full, not at every change', async () => {
    await tick(450)
    loadSharedGraph()
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError') })
    const said = vi.spyOn(useUi.getState(), 'notify')
    useCalc.getState().setInput('1'); await tick(450)
    useCalc.getState().setInput('12'); await tick(450)
    set.mockRestore()
    expect(useUi.getState().toast?.text).toMatch(/Storage is full/)
    expect(useUi.getState().toast?.tick).toBe(1)
    said.mockRestore()
  })
})

describe('two tabs', () => {
  const other = (key: string, state: object) => act(() => { window.dispatchEvent(new StorageEvent('storage', { key, newValue: JSON.stringify({ state, version: 1 }) })) })
  it('adds to what the other tab saved instead of undoing it', async () => {
    loadSharedGraph()
    render(<App />)
    act(() => { useCalc.getState().setInput('half typ'); useSettings.getState().set({ mode: 'graphing' }) })
    await tick(450)
    const writes = vi.spyOn(Storage.prototype, 'setItem')
    other('oc-calculator', { input: 'theirs', entries: [{ id: 'z', src: '2+2', at: 1, pinned: false, ansRef: null }], memory: 9 })
    other('oc-settings', { angle: 'RAD', mode: 'standard' })
    other('oc-graph', { items: [{ id: 'g', src: 'y = 3x' }], view: HOME })
    other('oc-calculator', { nonsense: true })
    window.dispatchEvent(new StorageEvent('storage', { key: null }))
    expect(sources()).toEqual(['y = 3x'])
    expect(useSettings.getState()).toMatchObject({ angle: 'RAD', mode: 'graphing' })
    expect(useCalc.getState().input).toBe('half typ')
    await tick(450)
    // Writing back would bounce between the tabs without end.
    expect(writes).not.toHaveBeenCalled()
    writes.mockRestore()
  })
})
