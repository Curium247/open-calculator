import { beforeEach, describe, expect, it } from 'vitest'
import { evaluateHistory, useCalc } from '@/store/calculator'
import { useGraph } from '@/store/graph'
import { useSettings } from '@/store/settings'
import { decodeGraph, encodeGraph } from '@/store/share'
import { currentEnv, useVars } from '@/store/variables'
import { exportJson, parseWorkspace, useWorkspaces } from '@/store/workspaces'

const type = (s: string) => { useCalc.getState().setInput(s); useCalc.getState().commit() }
const results = () => { const { entries } = useCalc.getState(); const r = evaluateHistory(entries, currentEnv().env); return entries.map((e) => { const o = r.get(e.id)!.outcome; return o.kind === 'value' ? o.value : o.kind }) }

beforeEach(() => { useCalc.getState().replaceAll({ input: '', entries: [], memory: null }); useVars.setState({ defs: [], playing: [] }); useGraph.getState().clear(); useSettings.getState().set({ angle: 'DEG' }) })

describe('calculator', () => {
  it('chains Ans, and editing an old line updates what follows', () => {
    type('5*4'); type('Ans + 1')
    expect(results().sort()).toEqual([20, 21])
    useCalc.getState().editEntry(useCalc.getState().entries.find((e) => e.src === '5*4')!.id, '5*40')
    expect(results().sort()).toEqual([200, 201])
  })
  it('keeps Ans when the line it came from is deleted', () => {
    type('6*7'); type('Ans/2'); useCalc.getState().removeEntry(useCalc.getState().entries.find((e) => e.src === '6*7')!.id)
    expect(results()).toEqual([21])
  })
  it('stores assignments as variables', () => { type('a = 3'); type('b = 2a'); expect(currentEnv().env.vars).toMatchObject({ a: 3, b: 6 }) })
  it('undoes and redoes', () => { const c = useCalc.getState(); c.setInput('1'); c.setInput('12'); c.setInput('123'); c.undo(); expect(useCalc.getState().input).toBe('12'); c.redo(); expect(useCalc.getState().input).toBe('123') })
})
describe('sharing', () => {
  it('round-trips equations, variables and view', () => {
    useGraph.getState().add('y = a*x^2'); useVars.getState().setVar('a', '2'); useVars.getState().setVar('θ_1', '3')
    const d = decodeGraph(encodeGraph())!
    expect(d.items.map((i) => i.src)).toEqual(['y = a*x^2']); expect(d.vars.map((v) => [v.name, v.expr])).toContainEqual(['a', '2']); expect(d.vars.map((v) => v.name)).toContain('θ_1'); expect(d.bounds).toHaveLength(4)
  })
  it.each(['', '#g=', '#g=!!!', '#g=abcd', `#g=${btoa('null')}`, `#g=${btoa('[1,2]').replace(/=/g, '')}`, '#other'])('ignores junk %j', (h) => { const d = decodeGraph(h); expect(d === null || (d.items.length === 0 && d.vars.length === 0)).toBe(true) })
})
describe('workspaces', () => {
  it('exports and imports', () => {
    type('2+2'); useVars.getState().setVar('k', '9')
    const w = useWorkspaces.getState(); const cur = w.list.find((x) => x.id === w.current)!
    const back = parseWorkspace(exportJson(cur))!
    expect(back.data.calc.entries.map((e) => e.src)).toEqual(['2+2']); expect(back.data.vars.map((v) => v.name)).toEqual(['k'])
  })
  it('keeps workspaces separate', () => {
    type('1+1'); const first = useWorkspaces.getState().current
    useWorkspaces.getState().create('Two', false); expect(useCalc.getState().entries).toHaveLength(0); type('9*9')
    useWorkspaces.getState().switchTo(first); expect(useCalc.getState().entries.map((e) => e.src)).toEqual(['1+1'])
  })
  it('rejects foreign files and cleans hostile ones', () => {
    for (const s of ['', '{', 'null', '[]', '{"app":"other","data":{}}']) expect(parseWorkspace(s)).toBeNull()
    const w = parseWorkspace(JSON.stringify({ app: 'open-calculator', name: 5, data: { calc: { entries: [null, 3, { src: { x: 1 } }] }, vars: [{ name: '__proto__', expr: '1' }, { name: 'e', expr: '3' }, { name: 'sin', expr: '1' }, { name: 'a', expr: '1' }, { name: 'a', expr: '2' }], graph: { items: [{ src: 'y=x', color: 1e9 }], view: { ux: 'no' } } } }))!
    expect(w.data.vars.map((v) => v.name)).toEqual(['a']); expect(w.data.graph.items[0].color).toBeLessThan(8); expect(w.data.graph.view.ux).toBeGreaterThan(0)
  })
})
