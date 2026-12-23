import { create } from 'zustand'

export type Panel = 'formulas' | 'settings' | 'tools' | 'workspaces' | 'steps'
export type ToolTab = 'solver' | 'matrix' | 'complex' | 'units'

interface UiStore {
  panel: Panel | null
  toolTab: ToolTab
  palette: boolean
  shortcuts: boolean
  formulaQuery: string
  /** Steps shown in the hint drawer: a history entry id, or 'live' for the current input. */
  stepsFor: string
  toast: { text: string; tick: number } | null
  open: (p: Panel | null) => void
  openTool: (t: ToolTab) => void
  openFormula: (q: string) => void
  openSteps: (id: string) => void
  set: (patch: Partial<Pick<UiStore, 'palette' | 'shortcuts' | 'formulaQuery'>>) => void
  notify: (text: string) => void
}

export const useUi = create<UiStore>()((set) => ({
  panel: null,
  toolTab: 'solver',
  palette: false,
  shortcuts: false,
  formulaQuery: '',
  stepsFor: 'live',
  toast: null,
  open: (panel) => set((s) => ({ panel: s.panel === panel ? null : panel })),
  openTool: (toolTab) => set({ panel: 'tools', toolTab }),
  openFormula: (formulaQuery) => set({ panel: 'formulas', formulaQuery }),
  openSteps: (stepsFor) => set({ panel: 'steps', stepsFor }),
  set: (patch) => set(patch),
  notify: (text) => set((s) => ({ toast: { text, tick: (s.toast?.tick ?? 0) + 1 } })),
}))
