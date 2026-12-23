import * as X from './exact'
import type { Exact } from './exact'
import type { Complex, Value } from './evaluate'
import { isComplex, isMatrix } from './evaluate'
import { formatNumber, numberLatex } from './format'

export interface Shown { latex: string; plain: string }

/** Finds √n/m or n/m behind a float; used only for complex parts and matrix entries. */
function nice(x: number, digits: number, exact: boolean): Shown {
  if (exact && Number.isFinite(x) && !Number.isInteger(x)) {
    for (let d = 2; d <= 60; d++) {
      const n = Math.round(x * d)
      if (n && Math.abs(x - n / d) < 1e-13 * Math.max(1, Math.abs(x))) {
        const e = X.rational(n, d)
        return { latex: X.toLatex(e), plain: X.toPlain(e) }
      }
    }
    for (let d = 1; d <= 12; d++) {
      const sq = Math.round((x * d) ** 2)
      if (sq > 1 && sq < 1e5 && Math.abs((x * d) ** 2 - sq) < 1e-12 * sq) {
        const r = X.sqrt(X.rational(sq))
        const e = r && X.div(x < 0 ? X.negate(r) : r, X.rational(d))
        if (e) return { latex: X.toLatex(e), plain: X.toPlain(e) }
      }
    }
  }
  const s = formatNumber(x, digits)
  return { latex: numberLatex(s), plain: s }
}

export interface ShowOptions { digits: number; exact: boolean; polar?: { angle: X.AngleMode } }

export function complexParts(z: Complex, k = 1): { r: number; theta: number } {
  return { r: Math.hypot(z.re, z.im), theta: Math.atan2(z.im, z.re) / k }
}

export function show(value: Value, exact: Exact | null, o: ShowOptions): Shown {
  if (typeof value === 'number') {
    if (o.exact && exact && X.isPresentable(exact)) return { latex: X.toLatex(exact), plain: X.toPlain(exact) }
    const s = formatNumber(value, o.digits)
    return { latex: numberLatex(s), plain: s }
  }
  if (isMatrix(value)) {
    const cells = value.rows.map((r) => r.map((x) => nice(x, o.digits, o.exact)))
    return {
      latex: `\\begin{bmatrix}${cells.map((r) => r.map((c) => c.latex).join('&')).join('\\\\[0.35em]')}\\end{bmatrix}`,
      plain: `[${cells.map((r) => r.map((c) => c.plain).join(', ')).join('; ')}]`,
    }
  }
  if (isComplex(value)) {
    if (o.polar) {
      const k = o.polar.angle === 'DEG' ? Math.PI / 180 : o.polar.angle === 'GRAD' ? Math.PI / 200 : 1
      const { r, theta } = complexParts(value, k)
      const [a, b] = [nice(r, o.digits, o.exact), nice(theta, o.digits, false)]
      const unit = o.polar.angle === 'DEG'
      return { latex: `${a.latex}\\operatorname{cis}\\left(${b.latex}${unit ? '^{\\circ}' : ''}\\right)`, plain: `${a.plain} cis(${b.plain}${unit ? '°' : ''})` }
    }
    const re = nice(value.re, o.digits, o.exact)
    const im = nice(Math.abs(value.im), o.digits, o.exact)
    const unit = (s: string) => (s === '1' ? '' : s)
    const sign = value.im < 0 ? '-' : value.re === 0 ? '' : '+'
    const head = (s: string) => (value.re === 0 ? '' : s)
    return { latex: `${head(re.latex)}${sign}${unit(im.latex)}i`, plain: `${head(re.plain)}${sign}${unit(im.plain)}i` }
  }
  return { latex: '', plain: '' }
}

/** True when S↔D would actually change what is on screen. */
export const canToggle = (value: Value, exact: Exact | null): boolean =>
  typeof value === 'number' ? exact !== null && !X.isInteger(exact) && X.isPresentable(exact) : true
