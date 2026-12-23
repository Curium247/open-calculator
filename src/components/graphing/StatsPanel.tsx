import { useEffect, useRef } from 'react'
import { formatNumber } from '@/engine/format'
import { binomCdf, normalCdf } from '@/engine/numeric'
import { fmt, useT } from '@/i18n'
import { useGraph, type StatsState } from '@/store/graph'
import { NumberField } from '../common/NumberField'
import { Segmented } from '../common/Segmented'
import { Tex } from '../common/Tex'

export function StatsPanel() {
  const t = useT()
  const s = useGraph((g) => g.stats)
  const { setStats } = useGraph.getState()
  const set = (p: Partial<StatsState>) => setStats(p)
  // Reframe when the shape changes, not while the shaded bounds are being dragged.
  // Nor on opening this tab, which would throw away the current zoom.
  const opened = useRef(false)
  useEffect(() => { if (opened.current && s.mode !== 'off') useGraph.getState().home(); opened.current = true }, [s.mode, s.mu, s.sigma, s.n, s.p])

  const p = s.mode === 'normal' ? normalCdf(s.lo, s.hi, s.mu, s.sigma) : Math.max(0, binomCdf(s.n, s.p, s.kHi) - (s.kLo > 0 ? binomCdf(s.n, s.p, s.kLo - 1) : 0))
  const pct = `${formatNumber(p * 100, 5)}%`
  const field = (label: string, value: number, on: (v: number) => void, valid?: (v: number) => boolean) => <label className="label">{label}<NumberField className="mt-1" value={value} onChange={on} valid={valid} /></label>
  const whole = (v: number) => Number.isInteger(v) && v >= 0
  return (
    <div className="flex flex-col gap-3 p-3">
      <Segmented wide label={t.graph.stats} value={s.mode} onChange={(mode) => set({ mode })} options={[{ value: 'off', label: t.stats.off }, { value: 'normal', label: t.stats.normal }, { value: 'binomial', label: t.stats.binomial }]} />
      {s.mode === 'off' && <p className="text-sm text-ink-2">{t.stats.note}</p>}
      {s.mode === 'normal' && (
        <>
          <div className="grid grid-cols-2 gap-2">
            {field(t.stats.mu, s.mu, (mu) => set({ mu, lo: s.lo + mu - s.mu, hi: s.hi + mu - s.mu }))}
            {field(t.stats.sigma, s.sigma, (sigma) => set({ sigma, lo: s.mu + ((s.lo - s.mu) * sigma) / s.sigma, hi: s.mu + ((s.hi - s.mu) * sigma) / s.sigma }), (v) => v > 0)}
            {field(t.stats.lower, s.lo, (lo) => set({ lo }), (v) => v <= s.hi)}
            {field(t.stats.upper, s.hi, (hi) => set({ hi }), (v) => v >= s.lo)}
          </div>
          <div className="flex flex-wrap gap-1.5">{[1, 2, 3].map((k) => <button key={k} type="button" className="btn btn-sm" onClick={() => set({ lo: s.mu - k * s.sigma, hi: s.mu + k * s.sigma })}>{fmt(t.stats.within, { n: k })}</button>)}</div>
          <Result big={pct} label={t.stats.probability} tex={`P(${formatNumber(s.lo, 6)}\\le X\\le ${formatNumber(s.hi, 6)})=${formatNumber(p, 6)}`}>
            <Tex>{`z_1=\\frac{${formatNumber(s.lo, 6)}-${paren(s.mu)}}{${formatNumber(s.sigma, 6)}}=${formatNumber((s.lo - s.mu) / s.sigma, 5)}`}</Tex>
            <Tex>{`z_2=\\frac{${formatNumber(s.hi, 6)}-${paren(s.mu)}}{${formatNumber(s.sigma, 6)}}=${formatNumber((s.hi - s.mu) / s.sigma, 5)}`}</Tex>
          </Result>
        </>
      )}
      {s.mode === 'binomial' && (
        <>
          <div className="grid grid-cols-2 gap-2">
            {field(t.stats.n, s.n, (n) => set({ n, kHi: Math.min(s.kHi, n), kLo: Math.min(s.kLo, n) }), (v) => whole(v) && v >= 1 && v <= 200)}
            {field(t.stats.p, s.p, (q) => set({ p: q }), (v) => v >= 0 && v <= 1)}
            {field(t.stats.kFrom, s.kLo, (kLo) => set({ kLo }), (v) => whole(v) && v <= s.kHi)}
            {field(t.stats.kTo, s.kHi, (kHi) => set({ kHi }), (v) => whole(v) && v >= s.kLo && v <= s.n)}
          </div>
          <Result big={pct} label={t.stats.probability} tex={s.kLo === s.kHi ? `P(X=${s.kLo})=${formatNumber(p, 6)}` : `P(${s.kLo}\\le X\\le ${s.kHi})=${formatNumber(p, 6)}`}>
            {s.kLo === s.kHi && <Tex>{`\\binom{${s.n}}{${s.kLo}}\\cdot ${s.p}^{${s.kLo}}\\cdot ${formatNumber(1 - s.p, 6)}^{${s.n - s.kLo}}`}</Tex>}
            <Tex>{`\\mu=np=${formatNumber(s.n * s.p, 6)}`}</Tex>
            <Tex>{`\\sigma=\\sqrt{np(1-p)}=${formatNumber(Math.sqrt(s.n * s.p * (1 - s.p)), 6)}`}</Tex>
          </Result>
        </>
      )}
    </div>
  )
}

const paren = (v: number) => (v < 0 ? `(${formatNumber(v, 6)})` : formatNumber(v, 6))
const Result = ({ big, label, tex, children }: { big: string; label: string; tex: string; children: React.ReactNode }) => (
  <div className="sheet flex flex-col gap-2 rounded-ctl border border-line p-3" aria-live="polite">
    <div className="flex items-baseline justify-between"><span className="text-sm text-ink-2">{label}</span><span dir="ltr" className="font-mono text-2xl font-medium text-accent">{big}</span></div>
    <div className="flex flex-col gap-2 overflow-x-auto overflow-y-hidden" dir="ltr"><Tex>{tex}</Tex>{children}</div>
  </div>
)
