// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const tick = (ms: number) => new Promise((r) => setTimeout(r, ms))
const SAVED = 520
const saved = (k: string) => JSON.parse(localStorage.getItem(k)!).state

/** Every key a tab writes is announced, as a browser does for its other tabs. */
const announce = (e: string) => window.dispatchEvent(new StorageEvent('storage', { key: e, newValue: localStorage.getItem(e) }))
let quota = Infinity
let writes: string[] = []
const real = Storage.prototype.setItem, realGet = Storage.prototype.getItem
/** When set, what a tab reads: storage as it was a moment ago, before the other tab's save arrived. */
let stale: Record<string, string> | null = null

/** A copy of the app's state on the shared storage: what a second tab, or a restart, is. */
async function tab() {
  vi.resetModules()
  const flushes: EventListener[] = [], add = window.addEventListener.bind(window)
  const spy = vi.spyOn(window, 'addEventListener').mockImplementation((type: string, f: unknown) => { add(type, f as EventListener); if (type === 'pagehide') flushes.push(f as EventListener) })
  const calc = await import('@/store/calculator'), graph = await import('@/store/graph'), vars = await import('@/store/variables'), work = await import('@/store/workspaces'), settings = await import('@/store/settings'), formulas = await import('@/store/formulas'), ui = await import('@/store/ui')
  const { loadSharedGraph } = await import('@/lib/actions')
  loadSharedGraph()
  spy.mockRestore()
  return {
    flush: () => flushes.forEach((f) => f(new Event('pagehide'))),
    calc: calc.useCalc.getState, graph: graph.useGraph.getState, vars: vars.useVars.getState, work: work.useWorkspaces.getState, settings: settings.useSettings.getState, formulas: formulas.useFormulas.getState, ui: ui.useUi.getState,
    answers: () => { const { entries } = calc.useCalc.getState(); const r = calc.evaluateHistory(entries, vars.currentEnv().env); return entries.map((e) => { const o = r.get(e.id)!.outcome; return o.kind === 'value' ? o.value : o.kind }) },
    animate: vars.animateSliders,
    line(src: string) { calc.useCalc.getState().setInput(src); calc.useCalc.getState().commit() },
    equations: () => graph.useGraph.getState().items.map((i) => i.src), lines: () => calc.useCalc.getState().entries.map((e) => e.src), names: () => vars.useVars.getState().defs.map((d) => d.name),
  }
}
const open = (t: Awaited<ReturnType<typeof tab>>, name: string) => t.work().switchTo(t.work().list.find((w) => w.name === name)!.id)

beforeEach(() => {
  localStorage.clear()
  quota = Infinity
  writes = []
  stale = null
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, k: string) { return stale ? stale[k] ?? null : realGet.call(this, k) })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
    const others = Object.keys(localStorage).filter((x) => x !== k).reduce((n, x) => n + localStorage.getItem(x)!.length, 0)
    if (others + v.length > quota) throw new DOMException('full', 'QuotaExceededError')
    const news = localStorage.getItem(k) !== v
    real.call(this, k, v)
    writes.push(k)
    if (news) setTimeout(() => announce(k), 1)
  })
})
afterEach(async () => { quota = Infinity; await tick(SAVED); vi.restoreAllMocks() })

describe('two tabs', () => {
  it('keep a variable added in one while a slider plays in the other', async () => {
    const a = await tab(); a.vars().setVar('a', '0', { min: -5, max: 5, step: 0.1 }); await tick(SAVED)
    const b = await tab(); b.vars().togglePlay('a')
    const playing = setInterval(() => b.animate(1 / 60), 16)
    try {
      await tick(900)
      a.vars().setVar('b', '7')
      await tick(1500)
      expect(a.names()).toEqual(['a', 'b'])
      expect(b.names().sort()).toEqual(['a', 'b'])
      expect(b.vars().playing).toEqual(['a'])
    } finally { clearInterval(playing) }
    await tick(SAVED)
    expect(saved('oc-variables').defs.map((d: { name: string }) => d.name).sort()).toEqual(['a', 'b'])
    expect(a.vars().defs.find((d) => d.name === 'a')!.expr).toBe(b.vars().defs.find((d) => d.name === 'a')!.expr)
  })
  it('keep everything both did at the same moment', async () => {
    const a = await tab(); a.graph().add('y = 0'); a.line('1'); await tick(SAVED)
    const b = await tab(); const first = b.graph().items[0].id
    a.line('2+2'); a.graph().add('y = 1'); a.vars().setVar('p', '1'); a.settings().set({ angle: 'RAD' }); a.formulas().save({ title: 'A', note: '', equation: 'a = b', levels: [], tags: [] })
    b.line('3+3'); b.graph().update(first, { visible: false }); b.graph().add('y = 2'); b.vars().setVar('q', '2'); b.settings().set({ digits: 5 }); b.formulas().save({ title: 'B', note: '', equation: 'a = c', levels: [], tags: [] })
    await tick(3 * SAVED)
    for (const t of [a, b, await tab()]) {
      expect(t.lines().sort()).toEqual(['1', '2+2', '3+3'])
      expect(t.equations().sort()).toEqual(['y = 0', 'y = 1', 'y = 2'])
      expect(t.graph().items.find((i) => i.src === 'y = 0')!.visible).toBe(false)
      expect(t.names().sort()).toEqual(['p', 'q'])
      expect(t.settings()).toMatchObject({ angle: 'RAD', digits: 5 })
      expect(t.formulas().custom.map((f) => f.title).sort()).toEqual(['A', 'B'])
    }
  })
  it('keep both edits when they save in the same instant and one never saw the other', async () => {
    const a = await tab(); a.line('1'); await tick(SAVED)
    const b = await tab(), before = localStorage.getItem('oc-calculator')!
    b.line('2'); await tick(SAVED); const theirs = localStorage.getItem('oc-calculator')!
    // Turn the clock back: B still has '2' and believes it is saved, but A saved over it without having seen it.
    real.call(localStorage, 'oc-calculator', before)
    const c = await tab(); c.line('3'); await tick(5)
    window.dispatchEvent(new Event('pagehide'))
    expect(localStorage.getItem('oc-calculator')).not.toBe(theirs)
    await tick(3 * SAVED)
    for (const t of [b, await tab()]) expect(t.lines().sort()).toEqual(['1', '2', '3'])
  })
  it('follow a removal, unless the other one has just changed the thing', async () => {
    const a = await tab(); const [x, y] = [a.graph().add('y = x'), a.graph().add('y = 2x')]; await tick(SAVED)
    const b = await tab()
    a.graph().remove(x); a.graph().remove(y); b.graph().update(y, { src: 'y = 3x' })
    await tick(3 * SAVED)
    expect([a.equations(), b.equations()]).toEqual([['y = 3x'], ['y = 3x']])
  })
  it('let go of a variable the other one deletes while its slider plays here', async () => {
    const a = await tab(); a.vars().setVar('a', '0', { min: -5, max: 5, step: 0.1 }); a.vars().setVar('b', '1', { min: -5, max: 5, step: 0.1 }); await tick(SAVED)
    const b = await tab(); b.vars().togglePlay('a')
    const playing = setInterval(() => b.animate(1 / 60), 16)
    try { await tick(900); a.vars().remove('a'); await tick(1500) } finally { clearInterval(playing) }
    expect([a.names(), b.names(), b.vars().playing]).toEqual([['b'], ['b'], []])
  })
  it('do not carry undo from one workspace into another', async () => {
    const a = await tab(); a.work().create('Two', false); a.graph().add('y = 7'); open(a, ''); await tick(SAVED)
    const b = await tab(); b.graph().add('y = 111'); b.graph().add('y = 222'); b.calc().setInput('1'); b.calc().setInput('12'); await tick(SAVED)
    open(a, 'Two'); await tick(SAVED)
    expect(b.equations()).toEqual(['y = 7'])
    b.graph().undo(); b.calc().undo()
    expect(b.equations()).toEqual(['y = 7'])
    expect(b.calc().input).toBe('')
    await tick(SAVED)
    open(b, ''); await tick(SAVED)
    for (const t of [a, b]) expect(t.equations()).toEqual(['y = 111', 'y = 222'])
  })
  it('do not let undo take away what the other one drew', async () => {
    const a = await tab(), b = await tab()
    b.graph().add('y = 1'); await tick(SAVED); a.graph().add('y = 2'); await tick(SAVED)
    b.graph().undo(); await tick(SAVED)
    expect(a.equations()).toContain('y = 2')
  })
  it('keep the typed line of every workspace', async () => {
    const a = await tab(); a.work().create('Two', false); a.calc().setInput('important line'); open(a, ''); await tick(SAVED)
    const b = await tab()
    open(a, 'Two'); await tick(SAVED)
    expect(b.calc().input).toBe('important line')
    open(b, ''); await tick(SAVED)
    expect(b.work().list.find((w) => w.name === 'Two')!.data.calc.input).toBe('important line')
    open(a, 'Two')
    expect(a.calc().input).toBe('important line')
  })
  it('keep a line typed in one when the other calculates and then leaves the workspace', async () => {
    const a = await tab(); a.work().create('Two', false); open(a, ''); await tick(SAVED)
    const b = await tab(); b.calc().setInput('half typed'); await tick(SAVED)
    a.line('1+1'); await tick(SAVED)
    expect([a.calc().input, b.calc().input]).toEqual(['', 'half typed'])
    open(a, 'Two'); await tick(SAVED)
    open(b, ''); await tick(SAVED)
    expect(b.calc().input).toBe('half typed')
    expect(b.lines()).toEqual(['1+1'])
  })
  it('keep work done in a workspace that the other one leaves or deletes in the same moment', async () => {
    const a = await tab(); a.work().create('Two', false); await tick(SAVED)
    const b = await tab(); const two = a.work().current
    b.graph().add('y = 5'); a.work().remove(two)
    await tick(3 * SAVED)
    for (const t of [a, b]) expect(t.work().list.find((w) => w.id === two)?.data.graph.items.map((i) => i.src)).toEqual(['y = 5'])
    open(a, ''); await tick(SAVED); b.line('8+8'); open(a, 'Two'); await tick(3 * SAVED)
    open(b, ''); expect(b.lines()).toEqual(['8+8'])
  })
  it('keep their own mode and line, follow the rest, and then stay quiet', async () => {
    const a = await tab(), b = await tab()
    a.settings().set({ mode: 'graphing' }); a.calc().setInput('half typ'); await tick(SAVED)
    b.settings().set({ angle: 'RAD' }); b.line('2+2'); b.calc().setMemory(9); await tick(2 * SAVED)
    expect(a.settings()).toMatchObject({ angle: 'RAD', mode: 'graphing' })
    expect(a.calc()).toMatchObject({ input: 'half typ', memory: 9 })
    expect(a.lines()).toEqual(['2+2'])
    expect(b.settings().mode).toBe('standard')
    writes = []; await tick(1500)
    expect(writes).toEqual([])
  })
  it('ignore damaged news', async () => {
    const a = await tab(); a.line('1+1'); await tick(SAVED)
    for (const bad of ['{"sta', 'null', '{"state":[]}']) { real.call(localStorage, 'oc-calculator', bad); announce('oc-calculator'); await tick(80) }
    window.dispatchEvent(new StorageEvent('storage', { key: null }))
    a.graph().add('y = x'); await tick(SAVED)
    expect([a.equations(), a.lines()]).toEqual([['y = x'], ['1+1']])
  })
})

describe('two tabs that save in the same instant', () => {
  type Tab = Awaited<ReturnType<typeof tab>>
  /** Both save, the second without having seen the first. */
  const together = (first: Tab, second: Tab) => {
    const before = { ...localStorage } as Record<string, string>
    first.flush(); stale = before; second.flush(); stale = null
  }
  const main = (t: Tab) => { const w = t.work().list.find((x) => !x.name)!; return w.id === t.work().current ? t.lines() : w.data.calc.entries.map((e) => e.src) }
  /** Main holds 1 and 2, y = 1 and a = 1. Another workspace is called Two. */
  async function start() {
    const z = await tab(); z.line('1'); z.line('2'); z.graph().add('y = 1'); z.vars().setVar('a', '1'); z.work().create('Two', false); z.line('22'); open(z, ''); z.flush(); await tick(150)
    return [await tab(), await tab()]
  }
  for (const what of ['makes a workspace', 'opens Two']) for (const first of ['the switch', 'the line'])
    it(`keep a line when the other ${what}; written first: ${first}`, async () => {
      const [a, b] = await start()
      b.line('3'); if (what === 'opens Two') open(a, 'Two'); else a.work().create('New', false)
      a.line('44')
      if (first === 'the switch') together(a, b); else together(b, a)
      await tick(3 * SAVED)
      const again = await tab()
      for (const t of [a, b, again]) expect(main(t)).toEqual(['1', '2', '3'])
      for (const t of [a, b, again]) expect(t.lines()).toEqual(what === 'opens Two' ? ['22', '44'] : ['44'])
    })
  it('keep a deletion, a drawing and a value when the other opens Two', async () => {
    const [a, b] = await start()
    b.calc().removeEntry(b.calc().entries[0].id); b.graph().add('y = 2'); b.vars().setVar('a', '5'); open(a, 'Two')
    together(a, b); await tick(3 * SAVED)
    const n = await tab(); open(n, '')
    expect([n.lines(), n.equations(), n.vars().defs.map((d) => d.expr)]).toEqual([['2'], ['y = 1', 'y = 2'], ['5']])
  })
  it('keep a line when the switch had already deleted another', async () => {
    const [a, b] = await start()
    a.calc().removeEntry(a.calc().entries[0].id); open(a, 'Two'); b.line('3')
    together(a, b); await tick(3 * SAVED)
    for (const t of [a, b, await tab()]) expect(main(t)).toEqual(['2', '3'])
  })
})

describe('a full storage', () => {
  it('saves what did not fit as soon as there is room', async () => {
    const a = await tab(); a.work().create('Big', false); a.graph().add(`y = ${Array(300).fill('x').join('+')}`); open(a, ''); await tick(SAVED)
    quota = Object.keys(localStorage).reduce((n, k) => n + localStorage.getItem(k)!.length, 0) + 20
    a.graph().add('y = x^2 + 12345'); await tick(SAVED)
    expect(a.ui().toast?.text).toMatch(/Storage is full/)
    expect(localStorage.getItem('oc-graph')).not.toContain('12345')
    a.work().remove(a.work().list.find((w) => w.name === 'Big')!.id); await tick(SAVED)
    expect(localStorage.getItem('oc-graph')).toContain('12345')
    expect((await tab()).equations()).toEqual(['y = x^2 + 12345'])
  })
  it('never shows one workspace under the name of another after a restart', async () => {
    const a = await tab(); a.graph().add('y = 1'); a.work().create('Two', false); a.graph().add('y = 2'); await tick(SAVED)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) { if (k !== 'oc-workspaces') throw new DOMException('full', 'QuotaExceededError'); real.call(this, k, v) })
    open(a, ''); await tick(SAVED)
    const again = await tab()
    expect(again.work().list.find((w) => w.id === again.work().current)!.name).toBe('')
    expect(again.equations()).toEqual(['y = 1'])
  })
})

describe('a restart', () => {
  it('keeps long sums, names and notes that the app accepted', async () => {
    const a = await tab(); const sum = Array(1000).fill('1234').join('+'), long = 'v'.repeat(45), text = 'word '.repeat(1000)
    a.line(sum); a.line('Ans/1000'); a.graph().add(`y = ${sum}`); a.vars().setVar(long, sum); a.calc().setInput(sum)
    a.work().rename('main', 'n'.repeat(120)); a.formulas().save({ title: 't'.repeat(300), note: text, equation: `a = ${sum}`, levels: [], tags: [] })
    expect(a.answers()).toEqual([1234000, 1234]); await tick(SAVED)
    const b = await tab()
    expect(b.answers()).toEqual([1234000, 1234])
    expect(b.calc().input).toBe(sum)
    expect(b.equations()).toEqual([`y = ${sum}`])
    expect(b.vars().defs).toMatchObject([{ name: long, expr: sum }])
    expect(b.work().list[0].name).toHaveLength(120)
    expect(b.formulas().custom[0]).toMatchObject({ note: text, title: 't'.repeat(300), equation: `a = ${sum}` })
  })
  it.each([['signs', `${'-'.repeat(60000)}1`], ['roots', `${'√'.repeat(9000)}4`], ['terms', Array(3000).fill('1').join('+')]])('opens with every other line when a saved one is far too deep: %s', async (_, bomb) => {
    localStorage.setItem('oc-settings', JSON.stringify({ state: { onboarded: true, lang: 'en', mode: 'standard' }, version: 1 }))
    localStorage.setItem('oc-calculator', JSON.stringify({ state: { input: bomb, entries: [{ id: 'a', src: bomb, at: 1 }, { id: 'b', src: '1+1', at: 1 }, { id: 'c', src: 'Ans*3', at: 1, ansRef: 'b' }], memory: null }, version: 1 }))
    const a = await tab()
    // Dropped, or kept with an ordinary error: either will do, as long as the app is there and the rest works.
    expect(a.answers().filter((x) => x !== 'error')).toEqual([2, 6])
    const { App } = await import('@/App')
    render(createElement(App))
    expect(screen.getByLabelText('Expression', { selector: 'input' })).toBeTruthy()
    expect(document.querySelector('.key-go')).toBeTruthy()
    act(() => a.line('2+3'))
    expect(a.answers().at(-1)).toBe(5)
  })
})
