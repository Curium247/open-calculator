import { useLayoutEffect } from 'react'
import { useSettings } from '@/store/settings'
import { inkOn, legibleAccent, THEMES } from '@/themes'

/** Mirrors appearance settings onto <html>, where the theme stylesheet picks them up. */
export function useAppearance(): void {
  const { lang, theme, accent, density, surface, uiScale, motion } = useSettings()
  useLayoutEffect(() => {
    const el = document.documentElement
    el.lang = lang
    el.dir = lang === 'he' ? 'rtl' : 'ltr'
    Object.assign(el.dataset, { theme, density, surface, motion })
    el.style.setProperty('--ui-scale', String(uiScale))
    const info = THEMES.find((t) => t.id === theme) ?? THEMES[0]
    if (accent) {
      const a = legibleAccent(accent, info.swatch[1], info.dark)
      el.style.setProperty('--accent', a)
      el.style.setProperty('--on-accent', inkOn(a))
      el.style.setProperty('--accent-soft', `color-mix(in srgb, ${a} 16%, var(--surface))`)
    } else for (const p of ['--accent', '--on-accent', '--accent-soft']) el.style.removeProperty(p)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(el).getPropertyValue('--bg').trim())
  }, [lang, theme, accent, density, surface, uiScale, motion])
}
