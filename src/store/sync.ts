import { useCalc } from './calculator'
import { CLEAN, cleanSnapshot, type Obj } from './clean'
import { useFormulas } from './formulas'
import { useGraph } from './graph'
import { same } from './merge'
import { followTabs } from './persist'
import { useSettings } from './settings'
import { useVars } from './variables'
import { restore, useWorkspaces } from './workspaces'

/** Shows what another tab has saved. Two tabs can be used side by side, so each keeps its mode and its half-typed line. */
export function syncTabs(): void {
  const start = {
    'oc-settings': useSettings.getInitialState(), 'oc-calculator': useCalc.getInitialState(), 'oc-variables': useVars.getInitialState(),
    'oc-graph': useGraph.getInitialState(), 'oc-workspaces': useWorkspaces.getInitialState(), 'oc-formulas': useFormulas.getInitialState(),
  }
  followTabs(Object.fromEntries(Object.entries(start).map(([k, s]) => [k, CLEAN[k](s as unknown as Obj)])), (d, switched) => {
    const { mode: _, ...settings } = d.settings
    if (Object.entries(settings).some(([k, v]) => !same(v, (useSettings.getState() as unknown as Obj)[k]))) useSettings.setState(settings)
    if (!same(d.custom, useFormulas.getState().custom)) useFormulas.setState({ custom: d.custom })
    const data = d.spaces.find((x) => x.id === d.current)!.data
    const whole = cleanSnapshot(data as Obj, true)
    useWorkspaces.setState({ list: d.spaces.map((x) => ({ ...x, data: cleanSnapshot(x.data as Obj, true) })), current: d.current })
    useGraph.setState(Object.fromEntries(Object.entries(d.display).filter(([, v]) => v !== undefined)))
    if (switched) { restore({ ...whole, units: undefined }); return }

    const { entries, memory } = whole.calc
    const calc = useCalc.getState()
    if (data.calc && !same([entries, memory], [calc.entries, calc.memory])) useCalc.setState({ entries, memory, browsing: null })
    if (data.vars && !same(whole.vars, useVars.getState().defs)) useVars.setState((s) => ({ defs: whole.vars, playing: s.playing.filter((n) => whole.vars.some((v) => v.name === n)) }))
    if (!data.graph) return
    const { items, ...rest } = whole.graph
    useGraph.setState(rest)
    // Undoing past a change from the other tab would take that change away.
    if (!same(items, useGraph.getState().items)) useGraph.setState((s) => ({ items, past: [], future: [], selected: items.some((i) => i.id === s.selected) ? s.selected : null }))
  })
}
