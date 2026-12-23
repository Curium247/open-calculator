export type ThemeId = 'light' | 'obsidian' | 'blueprint' | 'notebook' | 'nord' | 'contrast'

/** Everything else about a theme lives in themes.css; canvas code reads the same variables. */
export const THEMES: { id: ThemeId; dark: boolean; accent: string; swatch: [string, string, string] }[] = [
  { id: 'light', dark: false, accent: '#1d3fbb', swatch: ['#f3f5fa', '#ffffff', '#1d3fbb'] },
  { id: 'obsidian', dark: true, accent: '#8fb8ff', swatch: ['#111317', '#1b1e24', '#8fb8ff'] },
  { id: 'blueprint', dark: true, accent: '#5fdcf5', swatch: ['#0c1c3f', '#12264f', '#5fdcf5'] },
  { id: 'notebook', dark: false, accent: '#1f5c57', swatch: ['#efe6d2', '#fbf5e6', '#1f5c57'] },
  { id: 'nord', dark: true, accent: '#8fcad8', swatch: ['#2b313d', '#353c4a', '#8fcad8'] },
  { id: 'contrast', dark: true, accent: '#ffe500', swatch: ['#000000', '#000000', '#ffe500'] },
]

const channel = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16)
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
}
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

/** Black or white, whichever reads better on the given colour. */
export const inkOn = (hex: string): string => (contrast(hex, '#ffffff') >= contrast(hex, '#0b0d12') ? '#ffffff' : '#0b0d12')

const mix = (a: string, b: string, t: number): string => {
  const [p, q] = [parseInt(a.slice(1), 16), parseInt(b.slice(1), 16)]
  const ch = (s: number) => Math.round(((p >> s) & 255) * (1 - t) + ((q >> s) & 255) * t)
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`
}

/** Nudges a user-picked accent toward black or white until it is legible as text on the surface and on its own soft tint (see useAppearance). */
export function legibleAccent(hex: string, surface: string, dark: boolean): string {
  for (let t = 0; t <= 1; t += 0.05) {
    const c = mix(hex, dark ? '#ffffff' : '#000000', t)
    if (contrast(c, surface) >= 4.5 && contrast(c, mix(surface, c, 0.16)) >= 4.5) return c
  }
  return dark ? '#ffffff' : '#000000'
}
