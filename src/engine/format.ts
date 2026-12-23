/** Shared number formatting. All output is LTR maths text, never localised. */
export function formatNumber(x: number, digits = 10): string {
  if (Number.isNaN(x)) return '—'
  if (!Number.isFinite(x)) return x > 0 ? '∞' : '-∞'
  if (x === 0) return '0'
  // Digits before the decimal point are never dropped: 152414703552 is not 152414700000.
  const whole = Math.abs(x) < 1e12 ? Math.floor(Math.log10(Math.abs(x))) + 1 : 0
  digits = Math.max(digits, whole)
  const r = Number(x.toPrecision(digits))
  const a = Math.abs(r)
  if (a >= 1e12 || a < 1e-6) {
    const [m, e] = r.toExponential(digits - 1).split('e')
    return `${m.includes('.') ? m.replace(/\.?0+$/, '') : m}E${Number(e)}`
  }
  const fixed = r.toFixed(Math.min(20, Math.max(0, digits - 1 - Math.floor(Math.log10(a)))))
  return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed
}

export const numberLatex = (s: string): string =>
  s.replace('∞', '\\infty ').replace(/E(-?\d+)$/, '\\times 10^{$1}')

/** Decimal places suited to reading a value off a plot with the given pixel size. */
export function formatForScale(x: number, unitsPerPixel: number): string {
  const places = Math.min(12, Math.max(0, Math.ceil(-Math.log10(unitsPerPixel)) + 1))
  const s = x.toFixed(places)
  const t = s.includes('.') ? s.replace(/\.?0+$/, '') : s
  return t === '-0' ? '0' : t
}
