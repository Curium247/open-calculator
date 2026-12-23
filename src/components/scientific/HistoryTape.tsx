import { ChartSpline, Copy, CornerDownLeft, Download, EllipsisVertical, ListOrdered, Pin, Search, Sigma, Trash2 } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { memo, useMemo, useState } from 'react'
import { hintSteps, type LineResult } from '@/engine/calc'
import { toLatex } from '@/engine/latex'
import { useT } from '@/i18n'
import { copy, download, plot, plottable } from '@/lib/actions'
import { exportHistory } from '@/lib/exportHistory'
import { useCalc, useHistoryResults, type Entry } from '@/store/calculator'
import { useUi } from '@/store/ui'
import { currentEnv } from '@/store/variables'
import { Menu } from '../common/Menu'
import { EditableMath } from '../editor/EditableMath'
import { ErrorHelper } from '../error-helper/ErrorHelper'
import { answer, Outcome, useFormat } from './Outcome'

export function HistoryTape({ className = '' }: { className?: string }) {
  const t = useT()
  const entries = useCalc((s) => s.entries)
  const results = useHistoryResults()
  const format = useFormat()
  const [query, setQuery] = useState('')
  const [pinned, setPinned] = useState(false)
  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    const hit = (e: Entry) => {
      const line = results.get(e.id)
      return !q || e.src.toLowerCase().includes(q) || (!!line && !!answer(line, format, t)?.plain.toLowerCase().includes(q))
    }
    const kept = entries.filter((e) => (!pinned || e.pinned) && hit(e)).reverse()
    return [...kept.filter((e) => e.pinned), ...kept.filter((e) => !e.pinned)]
  }, [entries, results, query, pinned, format, t])

  const save = (kind: 'md' | 'csv' | 'tex') => {
    const rows = entries.map((e) => ({ entry: e, line: results.get(e.id) })).filter((r): r is { entry: Entry; line: LineResult } => !!r.line)
    void download(`open-calculator-history.${kind}`, exportHistory(kind, rows, format, t), { md: 'text/markdown', csv: 'text/csv', tex: 'application/x-tex' }[kind])
  }

  return (
    <section className={`card flex min-h-0 flex-col ${className}`} aria-label={t.history.title}>
      <header className="flex min-h-11 items-center gap-1 py-1.5 ps-4 pe-1.5">
        <h2 className="me-auto text-sm font-semibold">{t.history.title}</h2>
        {entries.length > 0 && (
          <>
            <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-pressed={pinned} aria-label={t.history.pinned} title={t.history.pinned} onClick={() => setPinned(!pinned)}><Pin size={15} /></button>
            <Menu
              className="btn btn-ghost btn-sm btn-icon" label={t.history.export} trigger={<Download size={15} />}
              items={[{ label: t.history.md, onSelect: () => save('md') }, { label: t.history.csv, onSelect: () => save('csv') }, { label: t.history.tex, onSelect: () => save('tex') }]}
            />
            <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={t.history.clear} title={`${t.history.clear}. ${t.history.clearNote}`} onClick={() => useCalc.getState().clearHistory()}><Trash2 size={15} /></button>
          </>
        )}
      </header>
      {(entries.length > 4 || query) && (
        <label className="relative mx-3 mb-2 block">
          <span className="sr-only">{t.history.search}</span>
          <Search size={15} className="absolute start-2.5 top-1/2 -translate-y-1/2 text-ink-2" aria-hidden />
          <input className="field !min-h-9 !ps-8 text-sm" type="search" placeholder={t.history.search} value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      )}
      <ol className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto border-t border-line">
        {!list.length && <li className="px-4 py-6 text-sm leading-relaxed text-ink-2">{entries.length ? t.history.none : t.history.empty}</li>}
        <AnimatePresence initial={false}>
          {list.map((e) => <Row key={e.id} entry={e} line={results.get(e.id)!} />)}
        </AnimatePresence>
      </ol>
    </section>
  )
}

const Row = memo(function Row({ entry: e, line }: { entry: Entry; line: LineResult }) {
  const t = useT()
  const format = useFormat()
  const { editEntry, removeEntry, togglePin, setInput } = useCalc.getState()
  const a = answer(line, format, t)
  const latex = line.node ? toLatex(line.node) : e.src
  const eq = line.outcome.kind === 'value' || line.outcome.kind === 'assign'
  return (
    <motion.li
      data-frame layout="position" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={{ duration: 0.18 }}
      className={`group border-b border-line px-4 py-2.5 ${e.pinned ? 'bg-accent-soft/50' : ''}`}
    >
      <div className="overflow-x-auto overflow-y-hidden px-1 py-1 -mx-1" dir="ltr">
        {line.node && <EditableMath src={e.src} node={line.node} tail={line.tail} diagnostics={line.diagnostics} onChange={(s) => editEntry(e.id, s)} />}
      </div>
      <div className="flex items-end gap-1" dir="ltr">
        <div className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden py-1 text-accent" dir="ltr"><Outcome line={line} /></div>
        <div className="flex shrink-0 text-ink-2">
          <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={t.history.insert} title={t.history.insert} onClick={() => setInput(e.src)}><CornerDownLeft size={15} /></button>
          <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-pressed={e.pinned} aria-label={e.pinned ? t.history.unpin : t.history.pin} title={e.pinned ? t.history.unpin : t.history.pin} onClick={() => togglePin(e.id)}><Pin size={15} fill={e.pinned ? 'currentColor' : 'none'} /></button>
          <Menu
            className="btn btn-ghost btn-sm btn-icon" label={t.common.more} trigger={<EllipsisVertical size={15} />}
            items={[
              plottable(e.src) && { label: t.history.plot, icon: <ChartSpline size={16} />, onSelect: () => plot(e.src) },
              hintSteps(line, currentEnv().env).length > 0 && { label: t.calc.steps, icon: <ListOrdered size={16} />, onSelect: () => useUi.getState().openSteps(e.id) },
              { label: t.history.latex, icon: <Sigma size={16} />, onSelect: () => copy(a ? (eq ? `${latex} = ${a.latex}` : `${latex} \\;\\Rightarrow\\; ${a.latex}`) : latex) },
              { label: t.history.text, icon: <Copy size={16} />, onSelect: () => copy(a ? (eq ? `${e.src} = ${a.plain}` : `${e.src}  →  ${a.plain}`) : e.src) },
              { label: t.common.remove, icon: <Trash2 size={16} />, danger: true, onSelect: () => removeEntry(e.id) },
            ]}
          />
        </div>
      </div>
      <ErrorHelper src={e.src} diagnostics={line.diagnostics} onChange={(s) => editEntry(e.id, s)} />
    </motion.li>
  )
})
