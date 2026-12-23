import { ArrowDownUp, Copy } from 'lucide-react'
import { useState } from 'react'
import { convert, UNITS, type UnitKind } from '@/data/units'
import { formatNumber } from '@/engine/format'
import { useLang, useT } from '@/i18n'
import { copy } from '@/lib/actions'
import { useSettings } from '@/store/settings'
import { NumberField } from '../common/NumberField'

const KINDS = Object.keys(UNITS) as UnitKind[]
export function UnitsTool() {
  const t = useT()
  const lang = useLang()
  const digits = useSettings((s) => s.digits)
  const [kind, setKind] = useState<UnitKind>('angle')
  const [amount, setAmount] = useState(180)
  const [pair, setPair] = useState<[string, string]>(['deg', 'rad'])
  const list = UNITS[kind]
  const from = list.find((x) => x.id === pair[0]) ?? list[0]
  const to = list.find((x) => x.id === pair[1]) ?? list[1]
  const out = formatNumber(convert(amount, from, to), Math.min(digits, 12))
  const pick = (side: 0 | 1, value: string) => (
    <select className="field" aria-label={side ? t.tools.to : t.tools.from} value={value} onChange={(e) => setPair(side ? [from.id, e.target.value] : [e.target.value, to.id])}>
      {list.map((x) => <option key={x.id} value={x.id}>{x[lang]} ({x.symbol})</option>)}
    </select>
  )
  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label={t.tools.units} className="flex flex-wrap gap-1.5">
        {KINDS.map((k) => <button key={k} type="button" className="chip" aria-pressed={k === kind} onClick={() => { setKind(k); setPair([UNITS[k][0].id, UNITS[k][1].id]); if (k !== 'angle') setAmount(1) }}>{t.tools.kinds[k]}</button>)}
      </div>
      <div className="grid grid-cols-[1fr_1.4fr] gap-2"><NumberField aria-label={t.tools.amount} value={amount} onChange={setAmount} />{pick(0, from.id)}</div>
      <button type="button" className="btn btn-icon self-center" aria-label={t.tools.swap} title={t.tools.swap} onClick={() => setPair([to.id, from.id])}><ArrowDownUp size={16} /></button>
      {pick(1, to.id)}
      <div className="sheet flex items-center gap-2 rounded-ctl border border-line p-4" aria-live="polite">
        <span dir="ltr" className="min-w-0 flex-1 overflow-x-auto text-start font-mono text-2xl text-accent">{out} <span className="text-base text-ink-2">{to.symbol}</span></span>
        <button type="button" className="btn btn-ghost btn-icon" aria-label={t.common.copy} onClick={() => copy(out)}><Copy size={16} /></button>
      </div>
      <table className="w-full text-sm"><tbody>
        {list.filter((x) => x.id !== from.id && x.id !== to.id).map((x) => <tr key={x.id} className="border-b border-line last:border-0"><td className="py-1.5 text-ink-2">{x[lang]}</td><td className="py-1.5 text-end font-mono"><bdi dir="ltr">{formatNumber(convert(amount, from, x), 8)} {x.symbol}</bdi></td></tr>)}
      </tbody></table>
    </div>
  )
}
