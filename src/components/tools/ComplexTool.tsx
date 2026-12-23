import { useRef, useState } from 'react'
import { complexParts } from '@/engine/present'
import type { Complex } from '@/engine/evaluate'
import { evaluateLine } from '@/engine/calc'
import { formatNumber } from '@/engine/format'
import { cosIn, sinIn, toRad } from '@/engine/numeric'
import { describe, useT } from '@/i18n'
import { inspect } from '@/lib/actions'
import { useSettings } from '@/store/settings'
import { NumberField } from '../common/NumberField'
import { Tex } from '../common/Tex'
import { Outcome, present, useFormat } from '../scientific/Outcome'
import { reveal } from '../formulas/reveal'

const S = 260
// Nearly all the digits a number has: at 12 of them, 2cis(80°)·3cis(100°) came out as −6 + 3.5E-12i.
const text = (z: Complex) => `(${formatNumber(z.re, 16)} + (${formatNumber(z.im, 16)})i)`

export function ComplexTool() {
  const t = useT()
  const format = useFormat()
  const angle = useSettings((s) => s.angle)
  const [z, put] = useState<Complex>({ re: 3, im: 4 })
  const [w, setW] = useState<Complex>({ re: 1, im: -2 })
  const [op, setOp] = useState('*')
  const k = toRad[angle]
  // Zero has no direction of its own. Remember the last one, or typing "0.5" as the modulus would lose the argument at its first digit.
  const [direction, setDirection] = useState(() => Math.atan2(4, 3))
  const { r } = complexParts(z)
  const theta = r === 0 ? direction / k : complexParts(z, k).theta
  const setZ = (c: Complex) => {
    put(c)
    if (c.re || c.im) setDirection(Math.atan2(c.im, c.re))
  }
  const setPolar = (m: number, th: number) => { setZ({ re: m * cosIn(th, angle), im: m * sinIn(th, angle) }); if (m === 0) setDirection(th * k) }
  const unit = angle === 'DEG' ? '^{\\circ}' : ''
  // The scale holds still during a drag; otherwise it chases the pointer and the point runs away.
  const [held, setHeld] = useState<number | null>(null)
  const dragging = useRef(false)
  const reach = held ?? Math.max(1, Math.hypot(z.re, z.im), Math.hypot(w.re, w.im)) * 1.25
  const release = () => { dragging.current = false; setHeld(null) }
  const at = (c: Complex) => [S / 2 + (c.re / reach) * (S / 2), S / 2 - (c.im / reach) * (S / 2)] as const
  const src = `${text(z)} ${op} ${text(w)}`
  const line = evaluateLine(src, { vars: {}, exact: {}, broken: {}, angle, complex: true })
  const problem = line.outcome.kind === 'error' ? line.diagnostics.find((d) => d.severity === 'error') : undefined
  const fields = (c: Complex, set: (c: Complex) => void, name: string) => (
    <fieldset className="grid grid-cols-2 gap-2"><legend className="label">{name}</legend>
      <label className="label">{t.tools.re}<NumberField className="mt-1" value={c.re} onChange={(re) => set({ ...c, re })} /></label>
      <label className="label">{t.tools.im}<NumberField className="mt-1" value={c.im} onChange={(im) => set({ ...c, im })} /></label>
    </fieldset>
  )
  const drag = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging.current) return
    const b = e.currentTarget.getBoundingClientRect()
    const step = reach > 20 ? 1 : reach > 2 ? 0.1 : 0.01
    const q = (v: number) => Number((Math.round(v / step) * step).toPrecision(8))
    setZ({ re: q((((e.clientX - b.left) / b.width) * 2 - 1) * reach), im: q((1 - ((e.clientY - b.top) / b.height) * 2) * reach) })
  }
  const polar = (label: string, c: Complex) => <div className="flex items-baseline justify-between gap-3 border-b border-line py-2 last:border-0"><dt className="text-sm text-ink-2">{label}</dt><dd dir="ltr"><Tex>{present(c.im === 0 ? c.re : c, null, { ...format, polar: false }).latex}</Tex></dd></div>
  return (
    <div className="flex flex-col gap-5">
      {fields(z, setZ, t.tools.number)}
      <div className="grid grid-cols-2 gap-2">
        <label className="label">{t.tools.mod}<NumberField className="mt-1" value={r} valid={(v) => v >= 0} onChange={(m) => setPolar(m, theta)} /></label>
        <label className="label">{t.tools.arg} ({angle})<NumberField className="mt-1" value={theta} onChange={(th) => setPolar(r, th)} /></label>
      </div>
      {/* Left-to-right in Hebrew too, or the labels grow back over the axes and points. */}
      <svg direction="ltr" viewBox={`0 0 ${S} ${S}`} className="sheet w-full max-w-72 cursor-crosshair touch-none self-center rounded-ctl border border-line" role="img" aria-label={t.tools.plane} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); dragging.current = true; setHeld(reach); drag(e) }} onPointerMove={drag} onPointerUp={release} onPointerCancel={release}>
        <g stroke="var(--axis)" strokeWidth="1.25"><path d={`M0 ${S / 2}H${S}M${S / 2} 0V${S}`} /></g>
        <g fill="var(--ink-2)" fontSize="11" fontFamily="IBM Plex Mono, monospace"><text x={S - 18} y={S / 2 - 6}>Re</text><text x={S / 2 + 6} y={12}>Im</text></g>
        <circle cx={S / 2} cy={S / 2} r={(r / reach) * (S / 2)} fill="none" stroke="var(--line-2)" strokeDasharray="3 4" />
        {([[z, 'var(--c0)', 'z'], [w, 'var(--c1)', 'w'], [{ re: z.re, im: -z.im }, 'var(--ink-2)', 'z̄']] as [Complex, string, string][]).map(([c, color, name]) => {
          const [x, y] = at(c)
          return <g key={name} stroke={color} fill={color}><path d={`M${S / 2} ${S / 2}L${x} ${y}`} strokeWidth="2" strokeDasharray={name === 'z̄' ? '4 4' : undefined} /><circle cx={x} cy={y} r="4.5" /><text x={x + 8} y={y - 6} stroke="none" fontSize="14" fontStyle="italic" fontFamily="KaTeX_Math, serif">{name}</text></g>
        })}
      </svg>
      <dl>
        {polar(t.tools.rect, z)}
        <div className="flex items-baseline justify-between gap-3 border-b border-line py-2"><dt className="text-sm text-ink-2">{t.tools.polar}</dt><dd dir="ltr"><Tex>{r === 0 ? '0' : `${present(r, null, format).latex}\\operatorname{cis}\\left(${formatNumber(theta, format.digits)}${unit}\\right)`}</Tex></dd></div>
        {polar(t.tools.conj, { re: z.re, im: -z.im })}
      </dl>
      {fields(w, setW, t.tools.second)}
      <div dir="ltr" className="flex gap-1.5">{(['+', '-', '*', '/'] as const).map((o) => <button key={o} type="button" className="btn btn-sm flex-1" aria-pressed={op === o} onClick={() => setOp(o)}><Tex>{`z ${{ '+': '+', '-': '-', '*': '\\cdot', '/': '/' }[o]} w`}</Tex></button>)}</div>
      <div className="sheet overflow-x-auto overflow-y-hidden rounded-ctl border border-line p-3 text-lg text-accent" aria-live="polite">
        <Outcome line={line} />
        {problem && <p className="text-sm text-danger"><span className="font-medium">{describe(problem, t).title}</span>. {describe(problem, t).why}</p>}
      </div>
      <button type="button" className="btn self-start" onClick={() => { useSettings.getState().set({ complex: true }); inspect(src); reveal() }}>{t.tools.insert}</button>
    </div>
  )
}
