import { ClipboardCopy, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { formatNumber } from '@/engine/format'
import { useT } from '@/i18n'
import { copy } from '@/lib/actions'
import { readNumber } from '@/lib/readNumber'
import { useGraph } from '@/store/graph'
import { useEnv } from '@/store/variables'
import { NumberField } from '../common/NumberField'
import { asFunction, plotOf, slopeOf } from './live'

/** Values of the chosen function, with an editable grid of x and any extra x the student adds. */
export function TablePanel() {
  const t = useT()
  const { env } = useEnv()
  const items = useGraph((s) => s.items)
  const selected = useGraph((s) => s.selected)
  const [start, setStart] = useState(-5)
  const [step, setStep] = useState(1)
  const [extra, setExtra] = useState<number[]>([])
  const [draft, setDraft] = useState('')

  const fns = items.flatMap((i) => { const f = asFunction(plotOf(i.src, env)); return f ? [{ item: i, f }] : [] })
  const cur = fns.find((x) => x.item.id === selected) ?? fns[0]
  if (!cur) return <p className="p-4 text-sm text-ink-2">{t.graph.noTable}</p>

  const slope = cur.item.derivative ? slopeOf(cur.f, env.angle).f : null
  const grid = Array.from({ length: 11 }, (_, i) => Number((start + i * step).toPrecision(12)))
  const xs = [...grid.map((x) => ({ x, own: false })), ...extra.filter((x) => !grid.includes(x)).map((x) => ({ x, own: true }))].sort((a, b) => a.x - b.x)
  const val = (y: number) => (Number.isFinite(y) ? formatNumber(y, 8) : null)
  const add = () => { const v = readNumber(draft); if (v !== null) { setExtra([...extra.filter((x) => x !== v), v]); setDraft('') } }

  return (
    <div className="flex flex-col gap-3 p-3">
      <label className="text-sm text-ink-2">{t.graph.tableOf}
        <select className="field field-math mt-1" value={cur.item.id} onChange={(e) => useGraph.getState().select(e.target.value)}>
          {fns.map(({ item }) => <option key={item.id} value={item.id}>{item.src}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="label">{t.graph.start}<NumberField className="mt-1" value={start} onChange={setStart} /></label>
        <label className="label">{t.graph.step}<NumberField className="mt-1" value={step} onChange={setStep} valid={(v) => v > 0} /></label>
      </div>
      <form className="flex gap-1.5" dir="ltr" onSubmit={(e) => { e.preventDefault(); add() }}>
        <input className="field field-math min-w-0" placeholder="x = 3/2" aria-label={t.graph.addRow} value={draft} onChange={(e) => setDraft(e.target.value)} autoComplete="off" />
        <button type="submit" className="btn" aria-label={t.graph.addRow} title={t.graph.addRow}><Plus size={16} /></button>
        <button type="button" className="btn btn-icon" aria-label={t.graph.copyTable} title={t.graph.copyTable} onClick={() => copy([`x\ty${slope ? "\ty'" : ''}`, ...xs.map(({ x }) => [x, val(cur.f.f(x)) ?? '', ...(slope ? [val(slope(x)) ?? ''] : [])].join('\t'))].join('\n'))}><ClipboardCopy size={16} /></button>
      </form>
      <div className="overflow-hidden rounded-ctl border border-line" dir="ltr">
        <table className="w-full border-collapse text-end font-mono text-sm tabular-nums">
          <thead><tr className="bg-sunken text-ink-2"><th scope="col" className="px-3 py-1.5 font-medium">x</th><th scope="col" className="px-3 py-1.5 font-medium" style={{ color: `var(--c${cur.item.color})` }}>y</th>{slope && <th scope="col" className="px-3 py-1.5 font-medium">y′</th>}<th className="w-8"><span className="sr-only">{t.graph.removeRow}</span></th></tr></thead>
          <tbody>
            {xs.map(({ x, own }) => (
              <tr key={x} className={`border-t border-line ${own ? 'bg-accent-soft/50' : ''}`}>
                <td className="px-3 py-1.5">{formatNumber(x, 8)}</td>
                {[cur.f.f(x), ...(slope ? [slope(x)] : [])].map((y, i) => <td key={i} className="px-3 py-1.5">{val(y) ?? <span className="font-sans text-xs text-ink-2">{t.graph.undefinedHere}</span>}</td>)}
                <td>{own && <button type="button" className="grid size-7 place-items-center text-ink-2 hover:text-danger" aria-label={t.graph.removeRow} onClick={() => setExtra(extra.filter((v) => v !== x))}><X size={14} /></button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
