// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { openSharedGraph } from '@/lib/actions'
import { useCalc } from '@/store/calculator'
import { useGraph } from '@/store/graph'
import { useSettings } from '@/store/settings'
import { encodeGraph } from '@/store/share'
import { useVars } from '@/store/variables'

const graph = () => useGraph.getState()
const vars = () => Object.fromEntries(useVars.getState().defs.map((d) => [d.name, d.expr]))

beforeEach(() => {
  useCalc.getState().replaceAll({ input: '', entries: [], memory: null })
  useVars.getState().replaceAll([])
  graph().replaceAll({ items: [], view: { cx: 0, cy: 0, ux: 1 / 40, uy: 1 / 40 } })
  useSettings.getState().set({ lang: 'en', mode: 'standard', angle: 'DEG', onboarded: true })
})

/** A link to y = a·x + b with a = 3 and b = 4, then a student's own graph with a = 7 and m = 1. */
function link(): string {
  useVars.getState().setVar('a', '3'); useVars.getState().setVar('b', '4'); graph().add('y = a*x + b')
  const hash = encodeGraph()
  useVars.getState().replaceAll([]); graph().replaceAll({ items: [], view: graph().view })
  useVars.getState().setVar('a', '7', { min: -9, max: 9, step: 1 }); useVars.getState().setVar('m', '1'); graph().add('y = a*x^2')
  return hash
}

describe('undo after opening a shared graph', () => {
  it.each(['at once', 'later'])('brings back the variables it changed, %s, and redo opens it again', async (when) => {
    const hash = link()
    expect(openSharedGraph(hash)).toBe(true)
    if (when === 'later') await Promise.resolve()
    expect(vars()).toEqual({ a: '3', b: '4', m: '1' })
    graph().undo()
    expect(vars()).toEqual({ a: '7', m: '1' })
    expect(useVars.getState().defs.find((d) => d.name === 'a')!.slider).toEqual({ min: -9, max: 9, step: 1 })
    expect(graph().items.map((i) => i.src)).toEqual(['y = a*x^2'])
    graph().redo()
    expect(vars()).toEqual({ a: '3', b: '4', m: '1' })
    expect(graph().items.map((i) => i.src)).toEqual(['y = a*x + b'])
  })
})
