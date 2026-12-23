import { Pause, Play, Plus, SlidersHorizontal, Trash2 } from 'lucide-react'
import { memo, useId, useMemo, useState } from 'react'
import { freeVars, CONSTANTS, GREEK } from '@/engine/names'
import { parse } from '@/engine/parser'
import { formatNumber } from '@/engine/format'
import { nameLatex } from '@/engine/latex'
import { checkName, type Slider, type VarDef } from '@/engine/variables'
import { fmt, useLang, useT } from '@/i18n'
import { useCalc } from '@/store/calculator'
import { useGraph } from '@/store/graph'
import { defaultSlider, numText, useEnv, useVars } from '@/store/variables'
import { NumberField } from '../common/NumberField'
import { Tex } from '../common/Tex'
import { ErrorHelper } from '../error-helper/ErrorHelper'
import { present, useFormat } from '../scientific/Outcome'

export function VariablesPanel({ className = '' }: { className?: string }) {
  const t = useT()
  const lang = useLang()
  const defs = useVars((s) => s.defs)
  return (
    <section className={`card flex min-h-0 flex-col ${className}`} aria-label={t.vars.title}>
      <h2 className="flex min-h-11 items-center px-4 text-sm font-semibold">{t.vars.title}</h2>
      <div className="min-h-0 flex-1 overflow-y-auto border-t border-line">
        <AddVariable />
        {defs.length ? <ul className="divide-y divide-line border-y border-line">{defs.map((d) => <VariableRow key={d.name} def={d} />)}</ul> : <p className="px-4 pb-4 text-sm leading-relaxed text-ink-2">{t.vars.empty}</p>}
        <h3 className="px-4 pt-4 pb-1 text-xs font-semibold text-ink-2">{t.vars.constants}</h3>
        <ul className="px-2 pb-2">
          {CONSTANTS.map((c) => (
            <li key={c.name}>
              <button type="button" className="flex min-h-10 w-full items-center gap-3 rounded-ctl px-2 text-start text-sm hover:bg-accent-soft" aria-label={fmt(t.vars.insert, { name: c.name })} onClick={() => useCalc.getState().insert(c.name)}>
                <Tex className="w-6 text-center">{c.latex}</Tex>
                <span className="min-w-0 flex-1 text-xs leading-snug text-ink-2">{c[lang]}</span>
                <span dir="ltr" className="font-mono text-xs">{formatNumber(c.value, 7)}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="border-t border-line px-4 py-3 text-xs leading-relaxed text-ink-2">{t.vars.axes}</p>
      </div>
    </section>
  )
}

function AddVariable() {
  const t = useT()
  const id = useId()
  const defs = useVars((s) => s.defs)
  const [name, setName] = useState('')
  const [expr, setExpr] = useState('')
  const [tried, setTried] = useState(false)
  const real = GREEK[name.trim()] ?? name.trim()
  const problem = checkName(real, defs.map((d) => d.name))
  const show = problem && name && (tried || problem !== 'format')
  return (
    <form
      className="p-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (problem || !expr.trim()) { setTried(true); return }
        useVars.getState().setVar(real, expr.trim())
        setName(''); setExpr(''); setTried(false)
        document.getElementById(`${id}n`)?.focus()
      }}
    >
      <div dir="ltr" className="flex items-center gap-1.5">
        <input id={`${id}n`} className="field field-math !w-16 text-center" placeholder="a" aria-label={t.vars.name} aria-invalid={!!show} aria-describedby={show ? `${id}p` : undefined} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" autoCapitalize="off" />
        <span className="text-ink-2">=</span>
        <input className="field field-math min-w-0" placeholder="3" aria-label={t.vars.value} aria-invalid={tried && !expr.trim()} value={expr} onChange={(e) => setExpr(e.target.value)} autoComplete="off" autoCapitalize="off" />
        <button type="submit" className="btn btn-icon" aria-label={t.vars.add} title={t.vars.add}><Plus size={18} /></button>
      </div>
      {show && <p id={`${id}p`} className="mt-1.5 text-xs text-danger">{t.vars.problems[problem]}</p>}
    </form>
  )
}

/** Where a name appears, so a change is never a surprise. */
function useUses(name: string, skip: boolean) {
  const entries = useCalc((s) => s.entries)
  const items = useGraph((s) => s.items)
  const input = useCalc((s) => s.input)
  const { results } = useEnv()
  const defs = useVars((s) => s.defs)
  return useMemo(() => {
    if (skip) return { vars: [], lines: 0, plots: 0, typing: false, deps: [] }
    const names = new Set(defs.map((d) => d.name))
    const reads = (src: string) => { const n = parse(src, names).node; return !!n && freeVars(n).has(name) }
    return {
      vars: [...results].filter(([, r]) => r.deps.includes(name)).map(([k]) => k), deps: results.get(name)?.deps ?? [],
      typing: reads(input), lines: entries.filter((e) => reads(e.src)).length, plots: items.filter((i) => reads(i.src)).length,
    }
  }, [name, skip, entries, items, input, results, defs])
}

export const VariableRow = memo(function VariableRow({ def, compact = false }: { def: VarDef; compact?: boolean }) {
  const t = useT()
  const format = useFormat()
  const { env, results } = useEnv()
  const playing = useVars((s) => s.playing.includes(def.name))
  const lit = useVars((s) => s.highlight === def.name)
  const { setVar, setSlider, remove, togglePlay, setHighlight } = useVars.getState()
  const [range, setRange] = useState(false)
  const uses = useUses(def.name, compact || playing)
  const places = [uses.typing && t.vars.input, uses.lines > 0 && `${t.vars.history} (${uses.lines})`, uses.plots > 0 && `${t.vars.plots} (${uses.plots})`].filter(Boolean)
  const r = results.get(def.name)
  const value = env.vars[def.name]
  const literal = def.expr.trim() !== '' && Number.isFinite(Number(def.expr))
  const s = def.slider
  const n = typeof value === 'number' ? value : 1
  // The value always lies on its track. A limit on the far side of it waits until it is fully typed ("1" on the way
  // to "15" must not touch a 12) and then takes the value along.
  const limits = (next: Slider) => {
    if (next.min >= next.max) return
    setSlider(def.name, next)
    const kept = Math.min(next.max, Math.max(next.min, n))
    if (kept !== n) setVar(def.name, numText(kept))
  }

  return (
    <li className={`px-3 py-2 ${lit ? 'bg-warn-soft' : ''}`} onPointerEnter={() => setHighlight(def.name)} onPointerLeave={() => setHighlight(null)}>
      <div className="flex items-center gap-1.5">
        <div dir="ltr" className="flex min-w-0 flex-1 items-center gap-1.5">
          <button type="button" className="btn btn-ghost btn-sm min-w-8 !px-1.5" aria-label={fmt(t.vars.insert, { name: def.name })} title={fmt(t.vars.insert, { name: def.name })} onClick={() => useCalc.getState().insert(def.name)}><Tex className="text-ink">{nameLatex(def.name)}</Tex></button>
          <span className="text-ink-2">=</span>
          <input className="field field-math !min-h-9 min-w-0" value={def.expr} aria-label={fmt(t.editor.fill, { name: def.name })} aria-invalid={!!r?.error} onChange={(e) => { if (playing) togglePlay(def.name); setVar(def.name, e.target.value) }} autoComplete="off" autoCapitalize="off" spellCheck={false} />
          {!literal && r?.value != null && <span className="max-w-28 shrink-0 overflow-x-auto overflow-y-hidden py-1 text-sm text-accent"><Tex>{`=${present(r.value, env.exact[def.name] ?? null, format).latex}`}</Tex></span>}
        </div>
        {s && literal && <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={`${playing ? t.vars.pause : t.vars.play} ${def.name}`} title={playing ? t.vars.pause : t.vars.play} onClick={() => togglePlay(def.name)}>{playing ? <Pause size={15} /> : <Play size={15} />}</button>}
        {!compact && <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-pressed={!!s} aria-label={`${s ? t.editor.sliderOff : t.editor.slider}: ${def.name}`} title={s ? t.editor.sliderOff : t.editor.slider} onClick={() => { if (s) setSlider(def.name, undefined); else { if (!literal) setVar(def.name, numText(n)); setSlider(def.name, defaultSlider(n)) } }}><SlidersHorizontal size={15} /></button>}
        <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={fmt(t.vars.remove, { name: def.name })} title={fmt(t.vars.remove, { name: def.name })} onClick={() => remove(def.name)}><Trash2 size={15} /></button>
      </div>
      {s && literal && (
        <div dir="ltr" className="flex items-center gap-2 ps-1 text-xs text-ink-2">
          <button type="button" className="min-h-6 min-w-7 font-mono hover:text-accent" aria-expanded={range} aria-label={t.vars.min} onClick={() => setRange(!range)}>{numText(s.min)}</button>
          <input type="range" className="range min-w-0 flex-1" aria-label={def.name} min={Math.min(s.min, n)} max={Math.max(s.max, n)} step={playing ? 'any' : s.step} value={n} onChange={(e) => { if (playing) togglePlay(def.name); setVar(def.name, numText(Number(e.target.value))) }} />
          <button type="button" className="min-h-6 min-w-7 font-mono hover:text-accent" aria-expanded={range} aria-label={t.vars.max} onClick={() => setRange(!range)}>{numText(s.max)}</button>
        </div>
      )}
      {s && literal && range && (
        <div className="mt-1 grid grid-cols-3 gap-2">
          <label className="label">{t.vars.min}<NumberField className="!min-h-8 text-sm" value={s.min} valid={(v) => v < s.max && (playing || v <= n)} onChange={(min) => setSlider(def.name, { ...s, min })} onSettle={(min) => limits({ ...s, min })} /></label>
          <label className="label">{t.vars.max}<NumberField className="!min-h-8 text-sm" value={s.max} valid={(v) => v > s.min && (playing || v >= n)} onChange={(max) => setSlider(def.name, { ...s, max })} onSettle={(max) => limits({ ...s, max })} /></label>
          <label className="label">{t.vars.step}<NumberField className="!min-h-8 text-sm" value={s.step} valid={(v) => v > 0} onChange={(step) => setSlider(def.name, { ...s, step })} /></label>
        </div>
      )}
      {r?.error && def.expr.trim() && <ErrorHelper className="mt-1.5" src={def.expr} diagnostics={[r.error]} onChange={(e) => setVar(def.name, e)} />}
      {!compact && !playing && (
        <p className="ps-2 pt-0.5 text-xs text-ink-2">
          {uses.deps.length > 0 && <>{t.vars.dependsOn} <Names list={uses.deps} />{' · '}</>}
          {uses.vars.length > 0 || places.length > 0 ? <>{t.vars.usedBy} {uses.vars.length > 0 && <Names list={uses.vars} />}{uses.vars.length > 0 && places.length > 0 && ' · '}{places.join(' · ')}</> : t.vars.unused}
        </p>
      )}
    </li>
  )
})
const Names = ({ list }: { list: string[] }) => <span dir="ltr" className="font-mono text-ink">{list.join(', ')}</span>

