import { nameLatex } from '@/engine/latex'
import { useT } from '@/i18n'
import { setMode } from '@/lib/actions'
import { useCalc } from '@/store/calculator'
import { useGraph } from '@/store/graph'
import { useSettings } from '@/store/settings'
import { useUi } from '@/store/ui'
import { Tex } from '../common/Tex'

/** First-run suggestions. Each one shows off something you would not guess from a keypad. */
export function Samples({ graphOnly = false, strip = false }: { graphOnly?: boolean; strip?: boolean }) {
  const t = useT()
  const done = () => useSettings.getState().set({ onboarded: true })
  const graph = () => { if (useSettings.getState().mode === 'standard') setMode('graphing') }
  const all = [
    { title: t.start.quad, note: t.start.quadNote, tex: 'y=a(x-h)^2+k', graph: true, run: () => { useGraph.getState().loadPreset({ exprs: ['y = a(x - h)^2 + k'], sliders: { a: [1, -5, 5, 0.1], h: [2, -10, 10, 0.1], k: [-3, -10, 10, 0.1] }, view: [-8, 10] }); graph() } },
    { title: t.start.sine, note: t.start.sineNote, tex: "\\sin x,\\;\\cos x", graph: true, run: () => { useGraph.getState().loadPreset({ exprs: ['y = sin(x)'], angle: 'RAD', derivative: true, tangent: 0.8, view: [-7, 7] }); graph() } },
    { title: t.start.formula, note: t.start.formulaNote, tex: `c^2=a^2+b^2-2ab\\cos ${nameLatex('γ')}`, graph: false, run: () => useUi.getState().openFormula(useSettings.getState().lang === 'he' ? 'קוסינוס' : 'law of cosines') },
    { title: t.start.edit, note: t.start.editNote, tex: '\\frac{3}{4}+\\sqrt{50}', graph: false, run: () => useCalc.getState().setInput('3/4 + sqrt(50)') },
  ].filter((s) => !graphOnly || s.graph)
  return (
    <ul className={strip ? 'flex snap-x gap-2 overflow-x-auto pb-1' : `grid gap-2 ${graphOnly ? '' : 'sm:grid-cols-2'}`}>
      {all.map((s) => (
        <li key={s.title} className={strip ? 'w-52 shrink-0 snap-start' : ''}>
          <button type="button" className="flex h-full w-full flex-col items-start gap-1 rounded-ctl border border-line bg-surface p-3 text-start transition-colors hover:border-accent hover:bg-accent-soft" onClick={() => { done(); s.run() }}>
            <Tex className="text-accent">{s.tex}</Tex>
            <span className="text-sm font-medium">{s.title}</span>
            <span className="text-xs text-ink-2">{s.note}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
