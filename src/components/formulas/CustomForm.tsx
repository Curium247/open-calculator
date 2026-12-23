import { useState } from 'react'
import { LEVELS, type Level } from '@/data/bagrutFormulas'
import { toLatex } from '@/engine/latex'
import { isConstant } from '@/engine/names'
import { hasErrors, parse } from '@/engine/parser'
import { normalizeInput } from '@/engine/tokenizer'
import { fmt, useT } from '@/i18n'
import { useFormulas, type CustomFormula } from '@/store/formulas'
import { useUi } from '@/store/ui'
import { Tex } from '../common/Tex'

export function CustomForm({ initial, onDone }: { initial: CustomFormula | null; onDone: () => void }) {
  const t = useT()
  const [title, setTitle] = useState(initial?.title ?? '')
  const [equation, setEquation] = useState(initial?.equation ?? '')
  const [note, setNote] = useState(initial?.note ?? '')
  const [tags, setTags] = useState(initial?.tags.join(', ') ?? '')
  const [levels, setLevels] = useState<Level[]>(initial?.levels ?? [])
  const [tried, setTried] = useState(false)
  // Checked in the form it will be saved in, so that a pasted a² + b² = c² is fine.
  const p = parse(normalizeInput(equation))
  const bad = !p.node || hasErrors(p.diagnostics) || p.diagnostics.some((d) => d.code === 'EQ_MISSING_SIDE')
  // "e = m c^2" would silently mean 2.718… = m c^2. Formulas for π and φ, such as π = C/d, really are about the constant.
  const constant = p.node?.type === 'rel' && p.node.l.type === 'var' && isConstant(p.node.l.name) && !['π', 'φ'].includes(p.node.l.name) ? p.node.l.name : null
  const refused = bad || constant !== null
  return (
    <form
      className="mb-4 flex flex-col gap-3 rounded-card border border-line bg-sunken p-3.5"
      onSubmit={(e) => {
        e.preventDefault()
        if (refused || !title.trim()) { setTried(true); return }
        useFormulas.getState().save({ id: initial?.id, title: title.trim(), equation, note: note.trim(), levels, tags: tags.split(',').map((s) => s.trim()).filter(Boolean) })
        useUi.getState().notify(t.formulas.ownSaved)
        onDone()
      }}
    >
      <label className="label">{t.formulas.ownTitle}<input autoFocus className="field mt-1" value={title} aria-invalid={tried && !title.trim()} onChange={(e) => setTitle(e.target.value)} /></label>
      <label className="label">{t.formulas.ownEq}
        <input className="field field-math mt-1" value={equation} placeholder="E = m*v^2/2" aria-invalid={tried && refused} onChange={(e) => setEquation(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} />
        <span className="mt-1 block text-xs font-normal">{tried && refused ? <span className="text-danger">{bad ? t.formulas.ownBad : `${fmt(t.errors.READONLY_CONSTANT.title, { name: constant! })}. ${t.errors.READONLY_CONSTANT.why}`}</span> : t.formulas.ownEqHint}</span>
      </label>
      {p.node && <div className="sheet overflow-x-auto overflow-y-hidden rounded-ctl border border-line p-3 text-lg" dir="ltr"><Tex display>{toLatex(p.node)}</Tex></div>}
      <label className="label">{t.formulas.ownNote}<input className="field mt-1" value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <label className="label">{t.formulas.ownTags}<input className="field mt-1" value={tags} onChange={(e) => setTags(e.target.value)} /></label>
      <fieldset className="flex flex-wrap gap-1.5"><legend className="label">{t.formulas.ownLevel}</legend>
        {LEVELS.map((l) => <button key={l} type="button" className="chip" aria-pressed={levels.includes(l)} onClick={() => setLevels(levels.includes(l) ? levels.filter((x) => x !== l) : LEVELS.filter((x) => x === l || levels.includes(x)))}>{t.formulas.levels[l]}</button>)}
      </fieldset>
      <div className="flex justify-end gap-2"><button type="button" className="btn btn-ghost" onClick={onDone}>{t.common.cancel}</button><button type="submit" className="btn btn-primary">{t.common.save}</button></div>
    </form>
  )
}
