import { MotionConfig } from 'framer-motion'
import { useEffect, useState } from 'react'
import { CommandPalette } from './components/app/CommandPalette'
import { Header } from './components/app/Header'
import { Samples } from './components/app/Samples'
import { ShortcutsModal } from './components/app/ShortcutsModal'
import { Segmented } from './components/common/Segmented'
import { Toast } from './components/common/Toast'
import { FormulaDrawer } from './components/formulas/FormulaDrawer'
import { GraphView } from './components/graphing/GraphView'
import { Display } from './components/scientific/Display'
import { HistoryTape } from './components/scientific/HistoryTape'
import { Keypad } from './components/scientific/Keypad'
import { StepsDrawer } from './components/scientific/StepsDrawer'
import { SettingsDrawer } from './components/settings/SettingsDrawer'
import { WorkspacesDrawer } from './components/settings/WorkspacesDrawer'
import { ToolsDrawer } from './components/tools/ToolsDrawer'
import { VariablesPanel } from './components/variables/VariablesPanel'
import { useAppearance } from './hooks/useAppearance'
import { useDesktop, useMedia } from './hooks/useMedia'
import { useShortcuts } from './hooks/useShortcuts'
import { useT } from './i18n'
import { useBack } from './lib/back'
import { useCalc } from './store/calculator'
import { useSettings } from './store/settings'
import { animateSliders, useVars } from './store/variables'

/** Runs only while a slider is playing. */
function useSliderAnimation() {
  const active = useVars((s) => s.playing.length > 0)
  useEffect(() => {
    if (!active) return
    let id = 0
    let last = performance.now()
    const loop = (now: number) => {
      animateSliders(Math.min(0.1, (now - last) / 1000))
      last = now
      id = requestAnimationFrame(loop)
    }
    id = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(id)
  }, [active])
}

export function App() {
  const t = useT()
  useAppearance()
  useShortcuts()
  useSliderAnimation()
  const wanted = useSettings((s) => s.mode)
  const motion = useSettings((s) => s.motion)
  const wide = useMedia('(min-width: 1100px)')
  const desktop = useDesktop()
  // Split needs width; on a narrow window it falls back without forgetting the choice.
  const mode = wanted === 'split' && !wide ? 'standard' : wanted

  return (
    <MotionConfig reducedMotion={motion === 'off' ? 'always' : 'user'}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded-ctl focus:bg-raised focus:p-3">{t.app.skip}</a>
      <div className="flex h-full flex-col">
        <Header mode={mode} />
        <main id="main" className="min-h-0 flex-1 px-2 pb-[max(0.5rem,var(--safe-bottom))] sm:px-3 sm:pb-[max(0.75rem,var(--safe-bottom))]">
          {mode === 'graphing' && <GraphView stacked={!desktop} />}
          {mode === 'standard' && (desktop ? <Desktop /> : <Phone />)}
          {mode === 'split' && (
            <div className="flex h-full gap-3">
              <div className="flex w-[25rem] shrink-0 flex-col gap-3 overflow-y-auto"><Display /><Keypad narrow /><HistoryTape className="min-h-48 flex-1" /></div>
              <div className="min-w-0 flex-1"><GraphView stacked={!window.matchMedia('(min-width: 1500px)').matches} active={false} /></div>
            </div>
          )}
        </main>
      </div>
      <FormulaDrawer />
      <SettingsDrawer />
      <ToolsDrawer />
      <WorkspacesDrawer />
      <StepsDrawer />
      <CommandPalette />
      <ShortcutsModal />
      <Toast />
    </MotionConfig>
  )
}

/** Offered until the first calculation, then out of the way for good. */
function Welcome({ strip = false }: { strip?: boolean }) {
  const t = useT()
  const show = useSettings((s) => !s.onboarded)
  const fresh = useCalc((s) => !s.entries.length && !s.input)
  if (!show || !fresh) return null
  return <section aria-label={t.start.title}><h2 className="mb-2 text-sm font-semibold text-ink-2">{t.start.title}</h2><Samples strip={strip} /></section>
}

function Desktop() {
  return (
    <div className="grid h-full grid-cols-[minmax(15rem,1fr)_minmax(30rem,44rem)_minmax(15rem,1fr)] gap-3">
      <HistoryTape />
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto"><Display /><Keypad /><Welcome /></div>
      <VariablesPanel />
    </div>
  )
}

function Phone() {
  const t = useT()
  const [tab, setTab] = useState<'calc' | 'history' | 'vars'>('calc')
  const lines = useCalc((s) => s.entries.length)
  useBack(tab !== 'calc', () => setTab('calc'))
  return (
    <div className="mx-auto flex h-full max-w-2xl flex-col gap-2">
      <Segmented wide size="sm" label={t.common.more} value={tab} onChange={setTab} options={[{ value: 'calc', label: t.mode.standard }, { value: 'history', label: `${t.header.history}${lines ? ` (${lines})` : ''}` }, { value: 'vars', label: t.header.variables }]} />
      {tab === 'calc' && (
        <>
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto"><Display /><Welcome strip /></div>
          <Keypad />
        </>
      )}
      {tab === 'history' && <HistoryTape className="flex-1" />}
      {tab === 'vars' && <VariablesPanel className="flex-1" />}
    </div>
  )
}
