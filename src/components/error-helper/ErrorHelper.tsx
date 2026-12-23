import { AnimatePresence, motion } from 'framer-motion'
import { CircleAlert, Lightbulb, TriangleAlert, Wrench } from 'lucide-react'
import { useId, useState } from 'react'
import type { Diagnostic } from '@/engine/errors'
import { describe, fixLabel, useT } from '@/i18n'
import { applyFix } from '@/lib/actions'

interface Props {
  src: string
  diagnostics: readonly Diagnostic[]
  onChange: (src: string) => void
  /** Hide "not finished typing yet" problems until the student asks for an answer. */
  quiet?: boolean
  /** Start with the explanation open. */
  expanded?: boolean
  className?: string
}

/** Problems that merely mean "keep typing". */
const UNFINISHED = new Set(['TRAILING_OPERATOR', 'UNMATCHED_OPEN', 'MISSING_OPERAND', 'EMPTY_SLOT', 'EMPTY'])
export const isUnfinished = (d: Diagnostic): boolean => UNFINISHED.has(d.code)

/** Says what went wrong, why, and offers a repair. Warnings use amber and never block the answer. */
export function ErrorHelper({ src, diagnostics, onChange, quiet, expanded = false, className = '' }: Props) {
  const errors = diagnostics.filter((d) => d.severity === 'error' && !(quiet && isUnfinished(d)))
  // One error at a time: later ones are usually caused by the first.
  const shown = [...errors.slice(0, 1), ...(errors.length ? [] : diagnostics.filter((d) => d.severity === 'warning').slice(0, 2))]
  if (!shown.length) return null
  return (
    <div className={`flex flex-col gap-2 ${className}`} aria-live="polite">
      {shown.map((d) => <Item key={d.code} {...{ d, src, onChange, expanded }} />)}
    </div>
  )
}

function Item({ d, src, onChange, expanded }: { d: Diagnostic; src: string; onChange: (s: string) => void; expanded: boolean }) {
  const t = useT()
  const [open, setOpen] = useState(expanded)
  const id = useId()
  const { title, why } = describe(d, t)
  const error = d.severity === 'error'
  return (
    <div className={`rounded-ctl border px-3 py-2 text-sm ${error ? 'border-danger/35 bg-danger-soft' : 'border-warn/35 bg-warn-soft'}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        {error ? <CircleAlert size={17} className="shrink-0 text-danger" aria-hidden /> : <TriangleAlert size={17} className="shrink-0 text-warn" aria-hidden />}
        <span className={`font-medium ${error ? 'text-danger' : 'text-warn'}`}>{!error && <span className="sr-only">{t.helper.warning}: </span>}{title}</span>
        <button type="button" className="ms-auto inline-flex min-h-7 items-center gap-1 rounded-ctl px-1.5 text-xs font-medium text-ink underline decoration-ink-2/50 underline-offset-3 hover:decoration-ink" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          <Lightbulb size={13} aria-hidden /> {open ? t.helper.hide : t.helper.why}
        </button>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.p id={id} key="why" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.16 }} className="max-w-prose overflow-hidden leading-relaxed text-ink">
            <span className="block pt-1.5">{why}</span>
          </motion.p>
        )}
      </AnimatePresence>
      {d.fixes.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {d.fixes.map((f, i) => (
            <button key={`${f.labelKey}${i}`} type="button" className="btn btn-sm h-auto max-w-full py-1 text-start whitespace-normal" onClick={() => applyFix(f.action, src, onChange)}>
              <Wrench size={13} aria-hidden /> {fixLabel(f, t)}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
