import { Check, RotateCcw } from 'lucide-react'
import type { ReactNode } from 'react'
import { useT } from '@/i18n'
import { useSettings } from '@/store/settings'
import { useUi } from '@/store/ui'
import { THEMES } from '@/themes'
import { Drawer } from '../common/Drawer'
import { Segmented } from '../common/Segmented'
import { Tex } from '../common/Tex'

const ACCENTS = ['#1d3fbb', '#0b7285', '#14733f', '#a8560a', '#c2273d', '#a61e78', '#7a35b8']

const Row = ({ label, note, children }: { label: string; note?: string; children: ReactNode }) => (
  <div className="flex flex-col gap-1.5"><span className="text-sm font-medium">{label}</span>{children}{note && <span className="text-xs text-ink-2">{note}</span>}</div>
)
function Switch({ label, note, on, onChange }: { label: string; note?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="flex min-h-11 w-full items-center gap-3 text-start" onClick={() => onChange(!on)}>
      <span className="flex-1 text-sm font-medium">{label}{note && <span className="block text-xs font-normal text-ink-2">{note}</span>}</span>
      <span className={`relative h-6 w-10 shrink-0 rounded-full border transition-colors ${on ? 'border-accent bg-accent' : 'border-line-2 bg-sunken'}`}>
        <span className={`absolute top-1/2 size-4 -translate-y-1/2 rounded-full transition-all ${on ? 'end-1 bg-on-accent' : 'end-[1.125rem] bg-ink-2'}`} />
      </span>
    </button>
  )
}
const Slide = ({ label, value, min, max, step, show, onChange }: { label: string; value: number; min: number; max: number; step: number; show: string; onChange: (v: number) => void }) => (
  <label className="flex flex-col gap-0.5"><span className="flex justify-between text-sm font-medium">{label}<span dir="ltr" className="font-mono text-xs font-normal text-ink-2">{show}</span></span><input type="range" className="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} /></label>
)

export function SettingsDrawer() {
  const t = useT()
  const s = useSettings()
  const open = useUi((u) => u.panel === 'settings')
  const { set } = s
  return (
    <Drawer open={open} title={t.settings.title} onClose={() => useUi.getState().open(null)}>
      <div className="flex flex-col gap-6">
        <Row label={t.settings.theme}>
          <div role="radiogroup" aria-label={t.settings.theme} className="grid grid-cols-2 gap-2">
            {THEMES.map((th) => (
              // data-theme scopes the tokens, so each card previews itself.
              <button
                key={th.id} type="button" role="radio" aria-checked={s.theme === th.id} data-theme={th.id} onClick={() => set({ theme: th.id })}
                className={`sheet relative flex h-20 flex-col justify-between overflow-hidden rounded-ctl border-2 p-2.5 text-start text-ink transition-colors ${s.theme === th.id ? 'border-accent' : 'border-line hover:border-line-2'}`}
              >
                <Tex className="text-sm text-accent">{'y=x^2-4'}</Tex>
                <span className="text-xs font-medium">{t.settings.themes[th.id]}</span>
                {s.theme === th.id && <span className="absolute right-2 top-2 grid size-5 place-items-center rounded-full bg-accent text-on-accent"><Check size={13} strokeWidth={3} aria-hidden /></span>}
              </button>
            ))}
          </div>
        </Row>
        <Row label={t.settings.accent}>
          <div className="flex flex-wrap items-center gap-2">
            {ACCENTS.map((a) => <button key={a} type="button" aria-label={a} aria-pressed={s.accent === a} className={`size-8 rounded-full border-2 border-surface ${s.accent === a ? 'outline-2 outline-offset-1 outline-ink' : ''}`} style={{ background: a }} onClick={() => set({ accent: a })} />)}
            <input type="color" className="size-9 cursor-pointer rounded-ctl border border-line-2 bg-surface p-1" aria-label={t.settings.accent} value={s.accent ?? THEMES.find((x) => x.id === s.theme)!.accent} onChange={(e) => set({ accent: e.target.value })} />
            {s.accent && <button type="button" className="btn btn-sm btn-ghost" onClick={() => set({ accent: null })}>{t.settings.accentReset}</button>}
          </div>
        </Row>
        <Row label={t.settings.density}><Segmented wide size="sm" label={t.settings.density} value={s.density} onChange={(density) => set({ density })} options={(['compact', 'comfortable', 'spacious'] as const).map((v) => ({ value: v, label: t.settings.densities[v] }))} /></Row>
        <Row label={t.settings.surface}><Segmented wide size="sm" label={t.settings.surface} value={s.surface} onChange={(surface) => set({ surface })} options={(['crisp', 'soft', 'glass'] as const).map((v) => ({ value: v, label: t.settings.surfaces[v] }))} /></Row>
        <Slide label={t.settings.mathSize} min={0.8} max={1.8} step={0.1} value={s.mathSize} show={`${Math.round(s.mathSize * 100)}%`} onChange={(mathSize) => set({ mathSize })} />
        <Slide label={t.settings.uiScale} min={0.85} max={1.3} step={0.05} value={s.uiScale} show={`${Math.round(s.uiScale * 100)}%`} onChange={(uiScale) => set({ uiScale })} />
        <Row label={t.settings.keypad}><Segmented wide size="sm" label={t.settings.keypad} value={s.keypad} onChange={(keypad) => set({ keypad })} options={(['full', 'minimal'] as const).map((v) => ({ value: v, label: t.settings.keypads[v] }))} /></Row>
        <Row label={t.settings.hand}><Segmented wide size="sm" label={t.settings.hand} value={s.hand} onChange={(hand) => set({ hand })} options={(['left', 'right'] as const).map((v) => ({ value: v, label: t.settings.hands[v] }))} /></Row>
        <div className="flex flex-col">
          <Switch label={t.settings.motion} note={t.settings.motionNote} on={s.motion === 'system'} onChange={(v) => set({ motion: v ? 'system' : 'off' })} />
          <Switch label={t.settings.sound} on={s.sound} onChange={(sound) => set({ sound })} />
        </div>
        <Row label={t.settings.language}><Segmented wide size="sm" label={t.settings.language} value={s.lang} onChange={(lang) => set({ lang })} options={[{ value: 'en', label: 'English' }, { value: 'he', label: 'עברית' }]} /></Row>
        <section className="flex flex-col gap-3 border-t border-line pt-4">
          <h3 className="text-sm font-semibold">{t.settings.calc}</h3>
          <Slide label={t.settings.digits} min={3} max={14} step={1} value={s.digits} show={String(s.digits)} onChange={(digits) => set({ digits })} />
          <Switch label={t.settings.exact} on={s.exact} onChange={(exact) => set({ exact })} />
          <Switch label={t.settings.complex} note={t.settings.complexNote} on={s.complex} onChange={(complex) => set({ complex })} />
        </section>
        <button type="button" className="btn" onClick={() => { s.resetAppearance(); useUi.getState().notify(t.settings.resetDone) }}><RotateCcw size={15} aria-hidden /> {t.settings.reset}</button>
      </div>
    </Drawer>
  )
}
