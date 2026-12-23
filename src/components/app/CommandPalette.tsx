import { Search } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { FORMULAS, formulaLatex, searchFormulas } from '@/data/bagrutFormulas'
import { nameLatex } from '@/engine/latex'
import { useLang, useT } from '@/i18n'
import { NATIVE } from '@/lib/platform'
import { canSplit, plot, setMode, shareGraph, toggleSplit } from '@/lib/actions'
import { useCalc } from '@/store/calculator'
import { asFormula, useFormulas } from '@/store/formulas'
import { useGraph } from '@/store/graph'
import { useSettings } from '@/store/settings'
import { useUi } from '@/store/ui'
import { useVars } from '@/store/variables'
import { THEMES } from '@/themes'
import { Modal } from '../common/Modal'
import { Tex } from '../common/Tex'

interface Item { id: string; group: 'actions' | 'formulas' | 'themes' | 'variables'; label: string; tex?: string; extra?: string; run: () => void }

export function CommandPalette() {
  const open = useUi((s) => s.palette)
  return open ? <Palette /> : null
}

function Palette() {
  const t = useT()
  const lang = useLang()
  const defs = useVars((s) => s.defs)
  const custom = useFormulas((s) => s.custom)
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  const q = useDeferredValue(query)
  const list = useRef<HTMLDivElement>(null)
  const close = () => useUi.getState().set({ palette: false })

  const items = useMemo((): Item[] => {
    const ui = useUi.getState()
    const set = useSettings.getState().set
    const act = (id: string, label: string, run: () => void, extra = ''): Item => ({ id, group: 'actions', label, run, extra })
    const actions = [
      act('standard', t.mode.standard, () => setMode('standard'), 'standard calculator scientific רגיל'), act('graphing', t.mode.graphing, () => setMode('graphing'), 'graph plot גרף'),
      ...(canSplit() ? [act('split', t.mode.split, toggleSplit, 'split פיצול')] : []),
      act('formulas', t.formulas.title, () => ui.open('formulas'), 'formula library bagrut בגרות'), act('settings', t.settings.title, () => ui.open('settings'), 'settings theme appearance'),
      act('solver', `${t.tools.title}: ${t.tools.solver}`, () => ui.openTool('solver'), 'system equations solver'), act('matrix', `${t.tools.title}: ${t.tools.matrix}`, () => ui.openTool('matrix'), 'matrix determinant inverse'),
      act('complex', `${t.tools.title}: ${t.tools.complex}`, () => ui.openTool('complex'), 'complex polar cis'), act('units', `${t.tools.title}: ${t.tools.units}`, () => ui.openTool('units'), 'unit converter'),
      act('steps', t.steps_.title, () => ui.openSteps('live'), 'steps hint'), act('work', t.work.title, () => ui.open('workspaces'), 'workspace export import'),
      act('plot', t.calc.plot, () => plot(useCalc.getState().input), 'plot'), act('share', NATIVE ? t.graph.shareLink : t.graph.share, shareGraph, 'share url link'), act('cleargraph', t.graph.clear, () => useGraph.getState().clear(), 'clear graph'),
      act('clearhist', t.history.clear, () => useCalc.getState().clearHistory(), 'clear history'),
      act('deg', t.header.deg, () => set({ angle: 'DEG' }), 'DEG degrees'), act('rad', t.header.rad, () => set({ angle: 'RAD' }), 'RAD radians'), act('grad', t.header.grad, () => set({ angle: 'GRAD' }), 'GRAD gradians'),
      act('lang', t.header.language, () => set({ lang: lang === 'he' ? 'en' : 'he' }), 'language hebrew english עברית אנגלית'), act('keys', t.shortcuts.title, () => ui.set({ shortcuts: true }), 'keyboard shortcuts help'),
    ]
    const themes = THEMES.map((th): Item => ({ id: `th-${th.id}`, group: 'themes', label: t.settings.themes[th.id], extra: `${th.id} theme`, run: () => set({ theme: th.id }) }))
    const vars = defs.map((d): Item => ({ id: `v-${d.name}`, group: 'variables', label: `= ${d.expr}`, tex: nameLatex(d.name), extra: d.name, run: () => useCalc.getState().insert(d.name) }))
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    const hit = (i: Item) => words.every((w) => `${i.label} ${i.extra}`.toLowerCase().includes(w))
    const formulas = words.length
      ? searchFormulas([...FORMULAS, ...custom.map(asFormula)], q, null, null).slice(0, 12).map((f): Item => ({ id: f.id, group: 'formulas', label: f.title[lang], tex: formulaLatex(f), run: () => ui.openFormula(f.title[lang]) }))
      : []
    return [...actions.filter(hit), ...vars.filter(hit), ...themes.filter(hit), ...formulas]
  }, [q, t, lang, defs, custom])

  const cur = Math.min(at, Math.max(0, items.length - 1))
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }) }, [cur])
  const run = (i: Item | undefined) => { if (i) { close(); i.run() } }

  return (
    <Modal label={t.palette.placeholder} onClose={close} className="!mt-[12dvh] max-w-xl">
      <div className="flex max-h-[70dvh] flex-col">
        <label className="flex items-center gap-3 border-b border-line px-4">
          <Search size={18} className="text-ink-2" aria-hidden />
          <input
            autoFocus role="combobox" aria-expanded aria-controls="palette-list" aria-activedescendant={items[cur] ? `p-${items[cur].id}` : undefined} aria-label={t.palette.placeholder} className="min-h-13 w-full bg-transparent text-base outline-none placeholder:text-ink-2" placeholder={t.palette.placeholder} value={query}
            onChange={(e) => { setQuery(e.target.value); setAt(0) }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((cur + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % Math.max(1, items.length)) }
              if (e.key === 'Enter') { e.preventDefault(); run(items[cur]) }
            }}
          />
        </label>
        <div ref={list} id="palette-list" role="listbox" aria-label={t.palette.placeholder} className="min-h-0 overflow-y-auto p-1.5">
          {!items.length && <p className="px-3 py-6 text-center text-sm text-ink-2">{t.palette.empty}</p>}
          {items.map((i, k) => (
            <div key={i.id}>
              {(k === 0 || items[k - 1].group !== i.group) && <div className="px-2.5 pt-2.5 pb-1 text-xs font-semibold text-ink-2">{t.palette[i.group]}</div>}
              <div id={`p-${i.id}`} role="option" aria-selected={k === cur} className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-ctl px-2.5 text-sm ${k === cur ? 'bg-accent-soft' : ''}`} onPointerMove={() => { if (k !== cur) setAt(k) }} onClick={() => run(i)}>
                {i.group === 'variables' && i.tex && <Tex>{i.tex}</Tex>}
                <span className={i.group === 'variables' ? 'font-mono' : 'shrink-0'} dir={i.group === 'variables' ? 'ltr' : undefined}>{i.label}</span>
                {i.group === 'formulas' && i.tex && <span className="ms-auto min-w-0 overflow-hidden py-1 text-ink-2" dir="ltr"><Tex>{i.tex}</Tex></span>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  )
}
