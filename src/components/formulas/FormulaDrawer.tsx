import { ChartSpline, CornerDownLeft, Equal, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { CATEGORIES, formulaLatex, FORMULAS, LEVELS, searchFormulas, type Category, type Formula, type Level } from '@/data/bagrutFormulas'
import { nameLatex } from '@/engine/latex'
import { fmt, useLang, useT } from '@/i18n'
import { graphFormula, insertTemplate } from '@/lib/actions'
import { asFormula, useFormulas, type CustomFormula } from '@/store/formulas'
import { useUi } from '@/store/ui'
import { Drawer } from '../common/Drawer'
import { Tex } from '../common/Tex'
import { bidi } from './bidi'
import { CustomForm } from './CustomForm'
import { reveal } from './reveal'
import { SolverForm } from './SolverForm'

export function FormulaDrawer() {
  const t = useT()
  const open = useUi((s) => s.panel === 'formulas')
  const query = useUi((s) => s.formulaQuery)
  const setUi = useUi((s) => s.set)
  const custom = useFormulas((s) => s.custom)
  const [level, setLevel] = useState<Level | null>(null)
  const [category, setCategory] = useState<Category | null>(null)
  const [editing, setEditing] = useState<CustomFormula | 'new' | null>(null)
  const typed = useRef(query)
  // A formula picked in the command palette must not be hidden by filters left over from earlier.
  useEffect(() => {
    if (query === typed.current) return
    typed.current = query
    setLevel(null)
    setCategory(null)
  }, [query])
  const q = useDeferredValue(query)
  const all = useMemo(() => [...FORMULAS, ...custom.map(asFormula)], [custom])
  const list = useMemo(() => searchFormulas(all, q, level, category), [all, q, level, category])

  return (
    <Drawer
      wide open={open} title={t.formulas.title} onClose={() => useUi.getState().open(null)}
      header={
        <div className="flex flex-col gap-2 border-b border-line px-4 py-3">
          <label className="relative block">
            <span className="sr-only">{t.formulas.search}</span>
            <Search size={16} aria-hidden className="absolute start-3 top-1/2 -translate-y-1/2 text-ink-2" />
            <input type="search" className="field !ps-9" placeholder={t.formulas.search} value={query} onChange={(e) => { typed.current = e.target.value; setUi({ formulaQuery: e.target.value }) }} />
          </label>
          <div role="group" aria-label={t.formulas.ownLevel} className="flex flex-wrap gap-1.5">
            <button type="button" className="chip" aria-pressed={!level} onClick={() => setLevel(null)}>{t.formulas.all}</button>
            {LEVELS.map((l) => <button key={l} type="button" className="chip" aria-pressed={level === l} title={t.formulas.levelsLong[l]} onClick={() => setLevel(level === l ? null : l)}>{t.formulas.levels[l]}</button>)}
          </div>
          <select className="field !min-h-9 text-sm" aria-label={t.formulas.allTopics} value={category ?? ''} onChange={(e) => setCategory((e.target.value || null) as Category | null)}>
            <option value="">{t.formulas.allTopics}</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{t.formulas.categories[c]}</option>)}
          </select>
        </div>
      }
    >
      <div className="mb-3 flex items-center justify-between">
        <span className="text-sm text-ink-2" role="status">{fmt(t.formulas.count, { n: list.length })}</span>
        <button type="button" className="btn btn-sm" onClick={() => setEditing(editing ? null : 'new')}><Plus size={14} aria-hidden /> {t.formulas.addOwn}</button>
      </div>
      {editing && <CustomForm key={editing === 'new' ? 'new' : editing.id} initial={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />}
      {!list.length && <p className="py-6 text-sm text-ink-2">{category === 'custom' && !query ? t.formulas.ownEmpty : t.formulas.none}</p>}
      <ul className="flex flex-col gap-3">
        {list.map((f) => <Card key={f.id} f={f} onEdit={() => setEditing(custom.find((c) => c.id === f.id) ?? null)} />)}
      </ul>
    </Drawer>
  )
}

const Card = memo(function Card({ f, onEdit }: { f: Formula; onEdit: () => void }) {
  const t = useT()
  const lang = useLang()
  const [chosen, setSolving] = useState<string | null>(null)
  const latex = useMemo(() => formulaLatex(f), [f])
  const solvable = !!f.equation && f.vars.length > 0
  // Editing one's own formula can take the chosen unknown away.
  const solving = solvable && chosen !== null ? (f.vars.some((v) => v.name === chosen) ? chosen : f.vars[0].name) : null
  const other = lang === 'he' ? 'en' : 'he'
  const own = f.category === 'custom'
  return (
    <li className="overflow-hidden rounded-card border border-line [contain-intrinsic-size:auto_14rem] [content-visibility:auto]">
      <div className="flex items-start gap-2 px-3.5 pt-3">
        <div className="min-w-0 flex-1">
          <h3 className="leading-snug font-semibold">{f.title[lang]}</h3>
          {f.title[other] !== f.title[lang] && <p className="text-xs text-ink-2"><bdi lang={other}>{f.title[other]}</bdi></p>}
        </div>
        <span className="flex shrink-0 gap-1">{f.levels.map((l) => <span key={l} className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent">{t.formulas.levels[l]}</span>)}</span>
      </div>
      <div className="sheet mt-2.5 overflow-x-auto overflow-y-hidden border-y border-line px-3.5 py-4 text-lg" dir="ltr"><Tex display>{latex}</Tex></div>
      <div className="flex flex-col gap-2.5 px-3.5 py-3">
        {f.desc[lang] && <p className="text-sm leading-relaxed text-ink-2">{bidi(f.desc[lang])}</p>}
        {f.vars.some((v) => v[lang]) && (
          <ul className="flex flex-wrap gap-1.5" aria-label={t.formulas.legend}>
            {f.vars.map((v) => (
              <li key={v.name}>
                <button type="button" className="inline-flex min-h-7 items-center gap-1.5 rounded-ctl border border-line px-2 text-xs text-ink-2 enabled:hover:bg-accent-soft enabled:hover:text-ink disabled:cursor-default" aria-pressed={solving === v.name} disabled={!solvable} title={solvable ? fmt(t.formulas.solveNow, { name: v.name }) : undefined} onClick={() => setSolving(v.name)}>
                  <Tex className="text-ink">{nameLatex(v.name)}</Tex> {bidi(v[lang])}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className="btn btn-sm" onClick={() => { insertTemplate(f); reveal() }}><CornerDownLeft size={14} className="rtl:-scale-x-100" aria-hidden /> {t.formulas.insert}</button>
          {f.graph && <button type="button" className="btn btn-sm" onClick={() => { graphFormula(f); reveal() }}><ChartSpline size={14} aria-hidden /> {t.formulas.graph}</button>}
          {solvable && <button type="button" className="btn btn-sm" aria-expanded={!!solving} aria-pressed={!!solving} onClick={() => setSolving(solving ? null : f.vars[0].name)}><Equal size={14} aria-hidden /> {t.formulas.solve}</button>}
          {own && (
            <span className="ms-auto flex">
              <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={t.common.edit} onClick={onEdit}><Pencil size={14} /></button>
              <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={t.common.remove} onClick={() => useFormulas.getState().remove(f.id)}><Trash2 size={14} /></button>
            </span>
          )}
        </div>
        {solving && <SolverForm f={f} unknown={solving} onUnknown={setSolving} />}
      </div>
    </li>
  )
})
