import { ArrowRightLeft, ChartSpline, Copy, ListOrdered, Redo2, Undo2 } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { hintSteps } from '@/engine/calc'
import { isComplex } from '@/engine/evaluate'
import { toLatex } from '@/engine/latex'
import { normalizeInput } from '@/engine/tokenizer'
import { fmt, useT } from '@/i18n'
import { useMedia } from '@/hooks/useMedia'
import { copy, plot, plottable } from '@/lib/actions'
import { selection, useCalc, useLiveResult } from '@/store/calculator'
import { useSettings } from '@/store/settings'
import { useUi } from '@/store/ui'
import { numText } from '@/store/variables'
import { Segmented } from '../common/Segmented'
import { EditableMath } from '../editor/EditableMath'
import { ErrorHelper } from '../error-helper/ErrorHelper'
import { answer, Outcome, toggles, useFormat } from './Outcome'

const FREE = new Set(['x', 'y', 't', 'r', 'θ'])

/** The page: typeset equation, the source line behind it, and a live answer. */
export function Display() {
  const t = useT()
  const input = useCalc((s) => s.input)
  const memory = useCalc((s) => s.memory)
  const canUndo = useCalc((s) => s.past.length > 0)
  const canRedo = useCalc((s) => s.future.length > 0)
  const { setInput, undo, redo } = useCalc.getState()
  const { angle, complex, exact, polar, mathSize, set } = useSettings()
  const { line, env } = useLiveResult()
  const format = useFormat()
  const [asked, setAsked] = useState<string | null>(null)

  // Typing at the end of a long line keeps the end in view.
  const scroller = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { const el = scroller.current; if (el && selection.start === input.length) el.scrollLeft = el.scrollWidth }, [input])

  const submit = () => {
    const r = useCalc.getState().commit()
    setAsked(r && r.outcome.kind === 'error' ? input : null)
  }
  const value = line.outcome.kind === 'value' || line.outcome.kind === 'assign' ? line.outcome.value : null
  const hasComplex = (value !== null && isComplex(value)) || (line.outcome.kind === 'equation' && line.outcome.result.solutions.some((s) => typeof s.value !== 'number'))
  const steps = line.outcome.kind === 'error' ? [] : hintSteps(line, env)
  const noReal = line.outcome.kind === 'equation' && !complex && (line.outcome.result.discriminant ?? 0) < 0
  const shown = answer(line, format, t)

  return (
    <section className="card relative shrink-0 overflow-hidden shadow-card" aria-label={t.calc.input}>
      <div className="flex items-center gap-1.5 border-b border-line px-2 py-1.5">
        <Segmented
          size="sm" mono label={t.header.angle} value={angle} onChange={(a) => set({ angle: a })}
          options={[{ value: 'DEG', label: 'DEG', title: t.header.deg }, { value: 'RAD', label: 'RAD', title: t.header.rad }, { value: 'GRAD', label: 'GRAD', title: t.header.grad }]}
        />
        {memory !== null && <span className="rounded-full bg-accent-soft px-2 py-0.5 font-mono text-xs text-accent" title={fmt(t.calc.memHas, { value: numText(memory) })}>M</span>}
        {complex && <button type="button" className="rounded-full bg-accent-soft px-2 py-0.5 font-mono text-xs text-accent" title={t.calc.complexOn} aria-label={t.calc.complexOn} onClick={() => set({ complex: false })}>a+bi</button>}
        <span className="ms-auto flex">
          <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={t.header.undo} title={t.header.undo} disabled={!canUndo} onClick={undo}><Undo2 size={16} /></button>
          <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={t.header.redo} title={t.header.redo} disabled={!canRedo} onClick={redo}><Redo2 size={16} /></button>
        </span>
      </div>

      <div className="sheet" dir="ltr" data-frame>
        <div className="sheet-margin flex min-h-32 flex-col justify-center gap-2 px-4 pt-4 pb-3" style={{ fontSize: `${1.4 * mathSize}rem` }}>
          {/* Overflow is scrollable, with padding so token outlines are not clipped. */}
          <div ref={scroller} className="-mx-2 overflow-x-auto overflow-y-hidden px-2 py-2">
            {line.node ? (
              <EditableMath
                src={line.src} node={line.node} tail={line.tail} diagnostics={line.diagnostics} axes={FREE}
                onChange={(s, fresh) => setInput(s, undefined, fresh)}
              />
            ) : <span className="font-sans text-lg text-ink-2" dir="auto">{t.calc.placeholder}</span>}
          </div>
          <div className="flex min-h-9 flex-wrap items-center gap-2 text-[0.88em] text-accent">
            <div className="min-w-0 overflow-x-auto overflow-y-hidden py-1" aria-live="polite">{line.node?.type !== 'num' && <Outcome line={line} />}</div>
          </div>
        </div>
        <SourceField onSubmit={submit} />
      </div>

      {(shown || line.outcome.kind === 'curve') && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-line px-2 py-1.5">
          {toggles(line) && <button type="button" className="btn btn-sm" aria-pressed={exact} title={t.calc.toggle} aria-label={t.calc.toggle} onClick={() => set({ exact: !exact })}><ArrowRightLeft size={14} aria-hidden /> <span dir="ltr">S⇔D</span></button>}
          {hasComplex && <button type="button" className="btn btn-sm" aria-pressed={polar} title={t.calc.polar} aria-label={t.calc.polar} onClick={() => set({ polar: !polar })}><span dir="ltr" className="font-mono">r cis θ</span></button>}
          {plottable(input) && <button type="button" className="btn btn-sm" onClick={() => plot(input)}><ChartSpline size={14} aria-hidden /> {t.calc.plot}</button>}
          {steps.length > 0 && <button type="button" className="btn btn-sm" onClick={() => useUi.getState().openSteps('live')}><ListOrdered size={14} aria-hidden /> {t.calc.steps}</button>}
          {noReal && <button type="button" className="btn btn-sm" onClick={() => set({ complex: true })}>{t.calc.tryComplex}</button>}
          {shown && line.node && (
            <span className="ms-auto flex">
              <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={t.history.text} title={t.history.text} onClick={() => copy(shown.plain)}><Copy size={15} /></button>
              <button type="button" className="btn btn-ghost btn-sm font-mono" aria-label={t.history.latex} title={t.history.latex} onClick={() => copy(toLatex(line.node!))}>TeX</button>
            </span>
          )}
        </div>
      )}
      <ErrorHelper key={input === asked ? 'asked' : 'typing'} className="border-t border-line p-2" src={input} diagnostics={line.diagnostics} onChange={(s) => { setInput(s); setAsked(null) }} quiet={input !== asked} />
    </section>
  )
}

function SourceField({ onSubmit }: { onSubmit: () => void }) {
  const t = useT()
  const input = useCalc((s) => s.input)
  const caret = useCalc((s) => s.caret)
  const { setInput, browse } = useCalc.getState()
  const ref = useRef<HTMLInputElement>(null)
  const desktop = useMedia('(pointer: fine)')

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    if (document.activeElement === el) el.setSelectionRange(caret.start, caret.end)
    // Keep the end of long expressions in view after keypad presses.
    else if (caret.start === el.value.length) el.scrollLeft = el.scrollWidth
  }, [caret, input])
  useEffect(() => { if (desktop) ref.current?.focus({ preventScroll: true }) }, [desktop])

  const track = () => {
    const el = ref.current
    if (el) Object.assign(selection, { start: el.selectionStart ?? 0, end: el.selectionEnd ?? 0 })
  }
  return (
    <div className="flex items-center gap-2 border-t border-dashed border-line-2/50 bg-surface/70 px-3">
      <span className="font-mono text-ink-2 select-none" aria-hidden dir="ltr">›</span>
      <input
        id="calc-input" ref={ref} dir="ltr" className="min-h-11 w-full min-w-0 bg-transparent font-mono text-base outline-none placeholder:text-ink-2" value={input} aria-label={t.calc.input}
        // The keypad is the keyboard on touch screens, so the system one stays out of the way.
        inputMode={desktop ? 'text' : 'none'} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
        onChange={(e) => {
          const at = e.target.selectionStart ?? e.target.value.length
          setInput(e.target.value, normalizeInput(e.target.value.slice(0, at)).length)
        }}
        onSelect={track} onKeyUp={track} onPointerUp={track}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); onSubmit() }
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); browse(e.key === 'ArrowUp' ? -1 : 1) }
        }}
      />
    </div>
  )
}
