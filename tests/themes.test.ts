import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { contrast, inkOn, legibleAccent, THEMES } from '@/themes'

const css = readFileSync(new URL('../src/themes/themes.css', import.meta.url), 'utf8')
function tokens(id: string): Record<string, string> {
  const block = new RegExp(`\\[data-theme='${id}'\\] \\{([^}]*)\\}`).exec(css)?.[1] ?? ''
  return Object.fromEntries([...block.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]))
}

describe.each(THEMES.map((t) => [t.id, t] as const))('%s theme', (id, theme) => {
  const v = tokens(id)
  const text: [string, string][] = [
    ...['bg', 'surface', 'raised', 'sunken', 'paper', 'accent-soft'].flatMap((bg): [string, string][] => [['ink', bg], ['ink-2', bg]]),
    ...['surface', 'raised', 'paper', 'accent-soft', 'sunken'].map((bg): [string, string] => ['accent', bg]),
    ['on-accent', 'accent'], ['danger', 'surface'], ['danger', 'danger-soft'], ['danger', 'paper'], ['warn', 'surface'], ['warn', 'warn-soft'],
    ['ink', 'warn-soft'], ['ink', 'danger-soft'], ['ok', 'surface'], ['axis', 'paper'],
  ]
  it.each(text)('%s on %s meets AA for text', (fg, bg) => expect(contrast(v[fg], v[bg])).toBeGreaterThanOrEqual(4.5))
  it('control borders and curves meet 3:1', () => {
    expect(contrast(v['line-2'], v.surface)).toBeGreaterThanOrEqual(3)
    for (let i = 0; i < 8; i++) expect(contrast(v[`c${i}`], v.paper), `c${i}`).toBeGreaterThanOrEqual(3)
  })
  it('swatch matches the stylesheet', () => expect(theme.accent).toBe(v.accent))
  it('keeps any custom accent legible', () => {
    for (const pick of ['#ffff00', '#000000', '#ffffff', '#7f7f7f', '#ff0000']) {
      const a = legibleAccent(pick, v.surface, theme.dark)
      expect(contrast(a, v.surface)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(inkOn(a), a)).toBeGreaterThanOrEqual(4.5)
    }
  })
})
