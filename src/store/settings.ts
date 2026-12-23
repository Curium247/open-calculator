import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AngleMode } from '@/engine/exact'
import type { ThemeId } from '@/themes'
import { storage } from './persist'

export type Lang = 'en' | 'he'
export type Mode = 'standard' | 'graphing' | 'split'
export type Density = 'compact' | 'comfortable' | 'spacious'
export type Surface = 'crisp' | 'soft' | 'glass'

export interface Settings {
  lang: Lang
  mode: Mode
  theme: ThemeId
  accent: string | null
  density: Density
  surface: Surface
  mathSize: number
  uiScale: number
  keypad: 'full' | 'minimal'
  hand: 'right' | 'left'
  motion: 'system' | 'off'
  sound: boolean
  angle: AngleMode
  digits: number
  exact: boolean
  complex: boolean
  polar: boolean
  onboarded: boolean
}

export const DEFAULTS: Settings = {
  lang: 'en', mode: 'standard', theme: 'light', accent: null, density: 'comfortable', surface: 'soft', mathSize: 1, uiScale: 1,
  keypad: 'full', hand: 'right', motion: 'system', sound: false, angle: 'DEG', digits: 10, exact: true, complex: false, polar: false, onboarded: false,
}

interface Actions {
  set: (patch: Partial<Settings>) => void
  resetAppearance: () => void
}

const initial = (): Settings => {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return DEFAULTS
  return {
    ...DEFAULTS,
    lang: navigator.language?.toLowerCase().startsWith('he') ? 'he' : 'en',
    theme: window.matchMedia?.('(prefers-contrast: more)').matches ? 'contrast' : window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'obsidian' : 'light',
  }
}

export const useSettings = create<Settings & Actions>()(
  persist(
    (set) => ({
      ...initial(),
      set: (patch) => set(patch),
      // Language, mode and maths settings are not "appearance", so they survive a reset.
      resetAppearance: () => set(({ lang, mode, angle, digits, exact, complex, polar, onboarded }) => ({ ...DEFAULTS, lang, mode, angle, digits, exact, complex, polar, onboarded })),
    }),
    { name: 'oc-settings', storage, version: 1 },
  ),
)
