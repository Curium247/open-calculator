import { useEffect } from 'react'
import { canSplit, plot, setMode, toggleMode, toggleSplit } from '@/lib/actions'
import { useCalc } from '@/store/calculator'
import { useGraph } from '@/store/graph'
import { useSettings } from '@/store/settings'
import { useUi } from '@/store/ui'

const isField = (el: Element | null): boolean => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || (el as HTMLElement).isContentEditable)

/** Application-wide keys. Fields keep their own typing; only modified keys reach through them. */
export function useShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return
      const ui = useUi.getState()
      const settings = useSettings.getState()
      const field = document.activeElement
      const inCalc = field?.id === 'calc-input'
      const cmd = e.ctrlKey || e.metaKey

      if (cmd && e.code === 'KeyK') { e.preventDefault(); ui.set({ palette: !ui.palette, shortcuts: false }); return }
      if (e.key === 'Escape') {
        if (ui.palette || ui.shortcuts) ui.set({ palette: false, shortcuts: false })
        else if (ui.panel) ui.open(null)
        else if (inCalc) useCalc.getState().clear()
        return
      }
      if (ui.palette || ui.shortcuts) return

      if (cmd && (e.code === 'KeyZ' || e.code === 'KeyY')) {
        if (isField(field) && !inCalc) return
        e.preventDefault()
        const redo = e.code === 'KeyY' || e.shiftKey
        const target = settings.mode === 'graphing' || (settings.mode === 'split' && !inCalc && !!document.getElementById('graph-input')) ? useGraph.getState() : useCalc.getState()
        if (redo) target.redo(); else target.undo()
        return
      }
      if (e.altKey && !cmd) {
        const act: Record<string, () => void> = {
          KeyG: toggleMode,
          KeyS: () => { if (canSplit()) toggleSplit(); else setMode('standard') },
          KeyD: () => settings.set({ exact: !settings.exact }),
          KeyP: () => plot(useCalc.getState().input),
          KeyL: () => ui.open('formulas'),
        }
        const run = act[e.code]
        if (run) { e.preventDefault(); run() }
        return
      }
      if (e.key === '?' && (inCalc || !isField(field))) { e.preventDefault(); ui.set({ shortcuts: true }); return }

      // Typing anywhere lands in the calculator.
      if (cmd || isField(field) || settings.mode === 'graphing' || ui.panel) return
      const onControl = field && field !== document.body && field.id !== 'root'
      if (e.key.length === 1 && e.key !== ' ' && !(onControl && field.closest('[role="application"]'))) {
        e.preventDefault()
        document.getElementById('calc-input')?.focus()
        useCalc.getState().insert(e.key)
      } else if (!onControl && (e.key === 'Enter' || e.key === 'Backspace' || e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault()
        document.getElementById('calc-input')?.focus()
        if (e.key === 'Enter') useCalc.getState().commit()
        else if (e.key === 'Backspace') useCalc.getState().backspace()
        else useCalc.getState().browse(e.key === 'ArrowUp' ? -1 : 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
