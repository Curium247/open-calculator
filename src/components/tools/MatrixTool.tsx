import { CornerDownLeft } from 'lucide-react'
import { useMemo, useState } from 'react'
import { evaluateLine } from '@/engine/calc'
import { normalizeInput } from '@/engine/tokenizer'
import { fmt, useT } from '@/i18n'
import { inspect } from '@/lib/actions'
import { useSettings } from '@/store/settings'
import { useEnv } from '@/store/variables'
import { Segmented } from '../common/Segmented'
import { ErrorHelper } from '../error-helper/ErrorHelper'
import { Tex } from '../common/Tex'
import { Outcome } from '../scientific/Outcome'
import { reveal } from '../formulas/reveal'

type Cells = string[][]
const OPS = [
  { id: 'A+B', tex: 'A+B' }, { id: 'A-B', tex: 'A-B' }, { id: 'A*B', tex: 'A\\cdot B' }, { id: 'B*A', tex: 'B\\cdot A' },
  { id: 'det(A)', tex: '\\det A' }, { id: 'inv(A)', tex: 'A^{-1}' }, { id: 'transpose(A)', tex: 'A^{T}' },
  { id: 'det(B)', tex: '\\det B' }, { id: 'inv(B)', tex: 'B^{-1}' }, { id: 'transpose(B)', tex: 'B^{T}' },
]
const A0: Cells = [['2', '1', '0'], ['1', '3', '1'], ['0', '1', '1']]
const B0: Cells = [['1', '0', '2'], ['4', '1', '0'], ['0', '2', '1']]

export function MatrixTool() {
  const t = useT()
  const { env } = useEnv()
  const exact = useSettings((s) => s.exact)
  const [size, setSize] = useState<'2' | '3'>('2')
  const [a, setA] = useState(A0)
  const [b, setB] = useState(B0)
  const [op, setOp] = useState('A*B')
  const n = Number(size)
  const src = useMemo(() => {
    const text = (m: Cells) => `[${m.slice(0, n).map((r) => r.slice(0, n).map((c) => normalizeInput(c).trim() || '0').join(', ')).join('; ')}]`
    // In one pass, so that a cell holding a stored variable called B is left alone.
    return op.replace(/\b[AB]\b/g, (m) => text(m === 'A' ? a : b))
  }, [a, b, op, n])
  const line = evaluateLine(src, env)
  const grid = (name: 'A' | 'B', m: Cells, set: (m: Cells) => void) => (
    <div className="flex flex-col gap-1.5">
      <Tex className="text-lg">{name}</Tex>
      <div dir="ltr" className="grid gap-1 rounded-ctl border-x-2 border-ink-2 px-1.5 py-1" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        {m.slice(0, n).flatMap((r, i) => r.slice(0, n).map((c, j) => (
          <input key={`${i}${j}`} className="field field-math !min-h-9 !px-1 text-center" aria-label={fmt(t.tools.cell, { m: name, r: i + 1, c: j + 1 })} value={c} onFocus={(e) => e.target.select()} onChange={(e) => set(m.map((row, y) => (y === i ? row.map((v, x) => (x === j ? e.target.value : v)) : row)))} autoComplete="off" />
        )))}
      </div>
    </div>
  )
  return (
    <div className="flex flex-col gap-4">
      <Segmented size="sm" label={t.tools.matrix} value={size} onChange={setSize} options={[{ value: '2', label: '2 × 2' }, { value: '3', label: '3 × 3' }]} className="self-start" />
      <div className="grid grid-cols-2 gap-4">{grid('A', a, setA)}{grid('B', b, setB)}</div>
      <div role="radiogroup" aria-label={t.tools.result} dir="ltr" className="flex flex-wrap gap-1.5">
        {OPS.map((o) => <button key={o.id} type="button" role="radio" aria-checked={op === o.id} aria-label={o.id} className={`btn btn-sm ${op === o.id ? '!border-accent !bg-accent-soft !text-accent' : ''}`} onClick={() => setOp(o.id)}><Tex>{o.tex}</Tex></button>)}
      </div>
      <div className="sheet overflow-x-auto overflow-y-hidden rounded-ctl border border-line p-4 text-lg text-accent" aria-live="polite" data-exact={exact}><Outcome line={line} /></div>
      <ErrorHelper src={src} diagnostics={line.diagnostics.map((d) => ({ ...d, fixes: [] }))} onChange={() => {}} />
      <button type="button" className="btn self-start" onClick={() => { inspect(src); reveal() }}><CornerDownLeft size={15} className="rtl:-scale-x-100" aria-hidden /> {t.tools.insert}</button>
    </div>
  )
}
