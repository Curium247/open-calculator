import { useCalc } from './calculator'
import { useFormulas } from './formulas'
import { useGraph } from './graph'
import { followTabs } from './persist'
import { useSettings } from './settings'
import { useVars } from './variables'
import { useWorkspaces } from './workspaces'

/** Keeps tabs in step. Each tab still has its own mode and half-typed line, so two can be used side by side. */
export function syncTabs(): void {
  followTabs({
    'oc-settings': ({ mode: _mode, ...s }) => useSettings.setState(s),
    'oc-calculator': ({ input: _input, ...s }) => useCalc.setState({ browsing: null, ...s }),
    'oc-variables': (s) => useVars.setState(s),
    'oc-graph': (s) => useGraph.setState(s),
    'oc-workspaces': (s) => useWorkspaces.setState(s),
    'oc-formulas': (s) => useFormulas.setState(s),
  })
}
