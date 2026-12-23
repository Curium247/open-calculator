import { BookOpen, Command, EllipsisVertical, FolderOpen, Keyboard, Languages, Palette, Wrench } from 'lucide-react'
import type { ReactNode } from 'react'
import { useSplittable, useWidth } from '@/hooks/useMedia'
import { useT } from '@/i18n'
import { setMode } from '@/lib/actions'
import { useSettings, type Mode } from '@/store/settings'
import { useUi, type Panel } from '@/store/ui'
import { Menu } from '../common/Menu'
import { Segmented } from '../common/Segmented'

export function Header({ mode, side = false }: { mode: Mode; side?: boolean }) {
  const t = useT()
  const lang = useSettings((s) => s.lang)
  const set = useSettings((s) => s.set)
  const panel = useUi((s) => s.panel)
  const { open, set: ui } = useUi.getState()
  const roomy = useWidth(1280) && !side
  const split = useSplittable()
  const wide = useWidth(768) && !side
  const nav = (p: Panel, icon: ReactNode, label: string) => (
    <button type="button" className={`btn btn-ghost ${roomy ? '!px-2.5' : 'btn-icon'}`} aria-pressed={panel === p} aria-label={label} title={label} onClick={() => open(p)}>{icon}{roomy && <span>{label}</span>}</button>
  )
  const flip = () => set({ lang: lang === 'he' ? 'en' : 'he' })
  return (
    <header className="app-header flex h-14 shrink-0 items-center gap-2 px-3 sm:px-4">
      <div className="brand flex min-w-0 flex-1 items-center gap-2.5">
        <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden><rect x="1" y="1" width="30" height="30" rx="7" fill="var(--accent)" /><path d="M7 8c3 15 7 17 9 17s6-2 9-17" fill="none" stroke="var(--on-accent)" strokeWidth="2.6" strokeLinecap="round" /><circle cx="16" cy="25" r="2.6" fill="var(--on-accent)" /></svg>
        <h1 className="hidden truncate text-[0.95rem] font-semibold tracking-tight lg:block" dir="ltr">{t.app.name}</h1>
      </div>
      <Segmented<Mode> label={t.mode.label} value={mode} onChange={setMode} options={[{ value: 'standard', label: t.mode.standard }, { value: 'graphing', label: t.mode.graphing }, ...(split ? [{ value: 'split' as const, label: t.mode.split }] : [])]} />
      <nav className="flex flex-1 items-center justify-end gap-0.5" aria-label={t.common.more}>
        {nav('formulas', <BookOpen size={18} />, t.header.formulas)}
        {wide && nav('tools', <Wrench size={18} />, t.header.tools)}
        {wide && nav('workspaces', <FolderOpen size={18} />, t.header.workspaces)}
        {wide && <button type="button" className="btn btn-ghost btn-icon" aria-label={t.header.palette} title={`${t.header.palette} (Ctrl K)`} onClick={() => ui({ palette: true })}><Command size={18} /></button>}
        {wide && <button type="button" className="btn btn-ghost btn-icon" aria-label={t.header.shortcuts} title={`${t.header.shortcuts} (?)`} onClick={() => ui({ shortcuts: true })}><Keyboard size={18} /></button>}
        {wide && <button type="button" className="btn btn-ghost !px-2.5" lang={lang === 'he' ? 'en' : 'he'} onClick={flip}>{t.header.language}</button>}
        {wide ? <button type="button" className="btn btn-ghost btn-icon" aria-pressed={panel === 'settings'} aria-label={t.header.settings} title={t.header.settings} onClick={() => open('settings')}><Palette size={18} /></button> : (
          <Menu
            label={t.common.more} trigger={<EllipsisVertical size={19} />}
            items={[
              { label: t.header.tools, icon: <Wrench size={17} />, onSelect: () => open('tools') }, { label: t.header.workspaces, icon: <FolderOpen size={17} />, onSelect: () => open('workspaces') },
              { label: t.header.settings, icon: <Palette size={17} />, onSelect: () => open('settings') }, { label: t.header.palette, icon: <Command size={17} />, onSelect: () => ui({ palette: true }) },
              { label: t.header.language, icon: <Languages size={17} />, onSelect: flip },
            ]}
          />
        )}
      </nav>
    </header>
  )
}
