import Fraction from 'fraction.js'

/**
 * Exact numbers of the form Σ q·√r·πᵖ·eᵏ with q rational, r square-free.
 * The set is closed under + − × and covers what school maths expects to see
 * unevaluated. Anything outside it returns null and the caller falls back to decimals.
 */
interface Term { q: Fraction; r: bigint; p: number; k: number }
export interface Exact { terms: Term[] }

export type AngleMode = 'DEG' | 'RAD' | 'GRAD'

const ONE = 1n
const MAX_DIGITS = 40

const gcd = (a: bigint, b: bigint): bigint => {
  let [x, y] = [a < 0n ? -a : a, b < 0n ? -b : b]
  while (y) [x, y] = [y, x % y]
  return x
}
const numer = (q: Fraction): bigint => q.s * q.n
const frac = (n: bigint | number, d: bigint | number = 1n): Fraction => new Fraction(n, d)

function build(terms: Term[]): Exact {
  const map = new Map<string, Term>()
  for (const t of terms) {
    const key = `${t.r}|${t.p}|${t.k}`
    const old = map.get(key)
    map.set(key, old ? { ...old, q: old.q.add(t.q) } : t)
  }
  return { terms: [...map.values()].filter((t) => t.q.n !== 0n) }
}

const guard = (x: Exact | null): Exact | null =>
  x && x.terms.length <= 6 && x.terms.every((t) => String(t.q.n).length <= MAX_DIGITS && String(t.q.d).length <= MAX_DIGITS) ? x : null

export const rational = (n: bigint | number, d: bigint | number = 1n): Exact => build([{ q: frac(n, d), r: ONE, p: 0, k: 0 }])
export const fromFraction = (q: Fraction): Exact => build([{ q, r: ONE, p: 0, k: 0 }])
export const PI_EXACT: Exact = { terms: [{ q: frac(1), r: ONE, p: 1, k: 0 }] }
export const E_EXACT: Exact = { terms: [{ q: frac(1), r: ONE, p: 0, k: 1 }] }
export const ZERO = rational(0)

/** Parses a literal such as "2.50" or "1E-3" without going through floating point. */
export function fromLiteral(raw: string): Exact | null {
  const m = /^(\d*)\.?(\d*)(?:e([+-]?\d+))?$/i.exec(raw)
  if (!m) return null
  const exp = Number(m[3] ?? 0) - m[2].length
  if (Math.abs(exp) > 30 || m[1].length + m[2].length > 30) return null
  const digits = BigInt((m[1] + m[2]) || '0')
  return exp >= 0 ? rational(digits * 10n ** BigInt(exp)) : rational(digits, 10n ** BigInt(-exp))
}

export const isZero = (x: Exact): boolean => x.terms.length === 0
export function asFraction(x: Exact): Fraction | null {
  if (isZero(x)) return frac(0)
  const [t] = x.terms
  return x.terms.length === 1 && t.r === ONE && t.p === 0 && t.k === 0 ? t.q : null
}
export const asInteger = (x: Exact): number | null => {
  const f = asFraction(x)
  return f && f.d === ONE && f.n < 2n ** 53n ? Number(numer(f)) : null
}

/** Exact comparison: −1, 0 or 1, or null when only a decimal could tell. */
export function compare(a: Exact, b: Exact): number | null {
  const d = sub(a, b)
  if (!d) return null
  if (isZero(d)) return 0
  const f = asFraction(d)
  return f ? Number(f.s) : null
}

export const add = (a: Exact, b: Exact): Exact | null => guard(build([...a.terms, ...b.terms]))
export const negate = (a: Exact): Exact => ({ terms: a.terms.map((t) => ({ ...t, q: t.q.neg() })) })
export const sub = (a: Exact, b: Exact): Exact | null => add(a, negate(b))

export function mul(a: Exact, b: Exact): Exact | null {
  const out: Term[] = []
  for (const x of a.terms) {
    for (const y of b.terms) {
      const g = gcd(x.r, y.r)
      out.push({ q: x.q.mul(y.q).mul(frac(g)), r: (x.r / g) * (y.r / g), p: x.p + y.p, k: x.k + y.k })
    }
  }
  return guard(build(out))
}

function invert(a: Exact): Exact | null {
  if (a.terms.length === 1) {
    const [t] = a.terms
    return { terms: [{ q: t.q.mul(frac(t.r)).inverse(), r: t.r, p: -t.p, k: -t.k }] }
  }
  if (a.terms.length === 2) {
    // Rationalise the denominator with the conjugate.
    const conj: Exact = { terms: [a.terms[0], { ...a.terms[1], q: a.terms[1].q.neg() }] }
    const den = mul(a, conj)
    if (!den || den.terms.length !== 1) return null
    const inv = invert(den)
    return inv && mul(conj, inv)
  }
  return null
}

export function div(a: Exact, b: Exact): Exact | null {
  if (isZero(b)) return null
  const inv = invert(b)
  return inv && mul(a, inv)
}

/** n = s²·r with r square-free, for n small enough to factor by trial division. */
function squarePart(n: bigint): { s: bigint; r: bigint } | null {
  if (n > 1_000_000_000_000n) {
    const root = nthRootInt(n, 2)
    return root === null ? null : { s: root, r: ONE }
  }
  let m = Number(n)
  let s = 1
  let r = 1
  for (let d = 2; d * d <= m; d++) {
    let c = 0
    while (m % d === 0) { m /= d; c++ }
    s *= d ** Math.floor(c / 2)
    if (c % 2) r *= d
  }
  return { s: BigInt(s), r: BigInt(r * m) }
}

function nthRootInt(n: bigint, k: number): bigint | null {
  if (n < 0n) return null
  const guess = BigInt(Math.round(Number(n) ** (1 / k)))
  for (const c of [guess - 1n, guess, guess + 1n]) if (c >= 0n && c ** BigInt(k) === n) return c
  return null
}

export function sqrt(a: Exact): Exact | null {
  if (isZero(a)) return ZERO
  if (a.terms.length === 1) {
    const [t] = a.terms
    if (t.r !== ONE || t.p % 2 || t.k % 2 || t.q.s < 0n) return null
    const sq = squarePart(t.q.n * t.q.d)
    return sq && { terms: [{ q: frac(sq.s, t.q.d), r: sq.r, p: t.p / 2, k: t.k / 2 }] }
  }
  // √(a + b√c) = √x ± √y when a² − b²c is a perfect square, e.g. √(3+2√2) = 1+√2.
  if (a.terms.length === 2 && a.terms.every((t) => t.p === 0 && t.k === 0)) {
    const rat = a.terms.find((t) => t.r === ONE)
    const rad = a.terms.find((t) => t.r !== ONE)
    if (!rat || !rad || rat.q.s < 0n) return null
    const disc = sqrt(fromFraction(rat.q.mul(rat.q).sub(rad.q.mul(rad.q).mul(frac(rad.r)))))
    const d = disc && asFraction(disc)
    if (!d) return null
    const x = sqrt(fromFraction(rat.q.add(d).div(2)))
    const y = sqrt(fromFraction(rat.q.sub(d).div(2)))
    return x && y && (rad.q.s < 0n ? sub(x, y) : add(x, y))
  }
  return null
}

export function root(a: Exact, n: number): Exact | null {
  if (n === 2) return sqrt(a)
  const f = asFraction(a)
  if (!f || n < 2 || n > 64 || !Number.isInteger(n)) return null
  if (f.s < 0n && n % 2 === 0) return null
  const p = nthRootInt(f.n, n)
  const q = nthRootInt(f.d, n)
  return p !== null && q !== null ? rational(f.s < 0n ? -p : p, q) : null
}

export function pow(a: Exact, b: Exact): Exact | null {
  const f = asFraction(b)
  if (!f) return null
  if (f.d !== ONE) {
    if (f.d > 64n) return null
    const base = root(a, Number(f.d))
    return base && pow(base, rational(numer(f)))
  }
  const n = Number(numer(f))
  if (isZero(a)) return n > 0 ? ZERO : null
  if (a.terms.length === 1) {
    const [t] = a.terms
    if (Math.abs(n) > 400) return null
    if (Math.abs(n) * Math.max(String(t.q.n).length - 1, String(t.q.d).length - 1) > MAX_DIGITS) return null
    const even = Math.floor(Math.abs(n) / 2)
    const q = (t.q.pow(n) as Fraction).mul(frac(t.r).pow(n < 0 ? -even : even) as Fraction)
    const oddRoot = Math.abs(n) % 2 === 1 && t.r !== ONE
    return guard(build([{ q: oddRoot && n < 0 ? q.div(frac(t.r)) : q, r: oddRoot ? t.r : ONE, p: t.p * n, k: t.k * n }]))
  }
  if (Math.abs(n) > 12) return null
  let out: Exact | null = rational(1)
  for (let i = 0; i < Math.abs(n) && out; i++) out = mul(out, a)
  return out && (n < 0 ? invert(out) : out)
}

export const toNumber = (x: Exact): number =>
  x.terms.reduce((s, t) => s + t.q.valueOf() * Math.sqrt(Number(t.r)) * Math.PI ** t.p * Math.E ** t.k, 0)

// ------------------------------------------------------- whole-number functions

const whole = (n: bigint): Exact | null => guard(fromFraction(frac(n)))
const isWhole = (f: Fraction): boolean => f.d === ONE
/** floor for either sign; Fraction's own division truncates towards zero. */
const floorOf = (f: Fraction): bigint => { const n = numer(f); const q = n / f.d; return n < 0n && q * f.d !== n ? q - 1n : q }

/** Rounding, divisibility and counting functions on fractions, without a trip through floating point. */
export function discrete(fn: string, xs: Fraction[]): Exact | null {
  const [a, b] = xs
  switch (fn) {
    case 'floor': return whole(floorOf(a))
    case 'ceil': return whole(-floorOf(a.neg()))
    case 'sign': return rational(a.n === 0n ? 0 : a.s)
    case 'mod': return b.n === 0n ? null : guard(fromFraction(a.sub(b.mul(frac(floorOf(a.div(b)))))))
    case 'round': {
      // Halves go away from zero.
      if (b && (!isWhole(b) || b.n > 30n)) return null
      const unit = frac(10).pow(b ? Number(numer(b)) : 0) as Fraction
      const m = floorOf(a.abs().mul(unit).add(frac(1, 2)))
      return guard(fromFraction(frac(a.s < 0n ? -m : m).div(unit)))
    }
    case 'min': case 'max': return fromFraction(xs.reduce((p, q) => (p.compare(q) * (fn === 'min' ? 1 : -1) <= 0 ? p : q)))
    case 'gcd': return xs.every(isWhole) ? whole(xs.map((x) => x.n).reduce(gcd)) : null
    case 'lcm': return xs.every(isWhole) ? whole(xs.map((x) => x.n).reduce((p, q) => (p && q ? (p / gcd(p, q)) * q : 0n))) : null
    case 'nCr': case 'nPr': {
      if (!isWhole(a) || !isWhole(b) || a.s < 0n || b.s < 0n || b.n > a.n) return null
      const k = fn === 'nCr' && b.n * 2n > a.n ? a.n - b.n : b.n
      let r = 1n
      for (let i = 1n; i <= k; i++) {
        r = fn === 'nCr' ? (r * (a.n - k + i)) / i : r * (a.n - i + 1n)
        if (r > 10n ** BigInt(MAX_DIGITS)) return null
      }
      return whole(r)
    }
    default: return null
  }
}

// ---------------------------------------------------------------- trigonometry

const rt = (q: Fraction, r: bigint): Term => ({ q, r, p: 0, k: 0 })
/** sin(15°·i) for i = 0..6 */
const SIN_TABLE: Exact[] = [
  ZERO,
  { terms: [rt(frac(1, 4), 6n), rt(frac(-1, 4), 2n)] },
  rational(1, 2),
  { terms: [rt(frac(1, 2), 2n)] },
  { terms: [rt(frac(1, 2), 3n)] },
  { terms: [rt(frac(1, 4), 6n), rt(frac(1, 4), 2n)] },
  rational(1),
]

/** The angle as a multiple of a half turn, when that is rational. */
export function halfTurns(x: Exact, mode: AngleMode): Fraction | null {
  if (isZero(x)) return frac(0)
  if (mode === 'RAD') {
    const [t] = x.terms
    return x.terms.length === 1 && t.r === ONE && t.p === 1 && t.k === 0 ? t.q : null
  }
  const f = asFraction(x)
  return f && f.div(mode === 'DEG' ? 180 : 200)
}

const fromHalfTurns = (q: Fraction, mode: AngleMode): Exact =>
  mode === 'RAD' ? build([{ q, r: ONE, p: 1, k: 0 }]) : fromFraction(q.mul(mode === 'DEG' ? 180 : 200))

function sinSteps(x: Exact, mode: AngleMode, offset: number): Exact | null {
  const h = halfTurns(x, mode)
  const steps = h && h.mul(12)
  if (!steps || steps.d !== ONE) return null
  const i = Number((((numer(steps) + BigInt(offset)) % 24n) + 24n) % 24n)
  const j = i % 12
  const val = SIN_TABLE[j <= 6 ? j : 12 - j]
  return i >= 12 ? negate(val) : val
}

export function trig(fn: string, x: Exact, mode: AngleMode): Exact | null {
  const s = sinSteps(x, mode, 0)
  const c = sinSteps(x, mode, 6)
  if (!s || !c) return null
  switch (fn) {
    case 'sin': return s
    case 'cos': return c
    case 'tan': return div(s, c)
    case 'cot': return div(c, s)
    case 'sec': return div(rational(1), c)
    case 'csc': return div(rational(1), s)
    default: return null
  }
}

const same = (a: Exact, b: Exact): boolean => {
  const d = sub(a, b)
  return d !== null && isZero(d)
}

export function invTrig(fn: string, x: Exact, mode: AngleMode): Exact | null {
  const base = fn.slice(3)
  // Principal ranges in steps of 15°.
  const [from, to] = base === 'cos' || base === 'sec' ? [0, 12] : base === 'cot' ? [1, 11] : [-6, 6]
  for (let i = from; i <= to; i++) {
    const angle = fromHalfTurns(frac(i, 12), mode)
    const val = trig(base, angle, mode)
    if (val && same(val, x)) return angle
  }
  return null
}

// -------------------------------------------------------------------- output

function ordered(x: Exact): Term[] {
  const rank = (t: Term) => (t.p === 0 && t.k === 0 ? 0 : 1)
  const ts = [...x.terms].sort((a, b) => rank(a) - rank(b) || (a.r === ONE ? -1 : b.r === ONE ? 1 : a.r > b.r ? -1 : 1) || b.p - a.p)
  if (ts.length > 1 && ts[0].q.s < 0n) {
    const i = ts.findIndex((t) => t.q.s > 0n)
    if (i > 0) ts.unshift(...ts.splice(i, 1))
  }
  return ts
}

interface Style { sqrt(r: bigint): string; frac(n: string, d: string, sum: boolean): string; pi: string; pow(base: string, n: number): string }
const LATEX: Style = {
  sqrt: (r) => `\\sqrt{${r}}`, frac: (n, d) => `\\frac{${n}}{${d}}`, pi: '\\pi ', pow: (b, n) => (n === 1 ? b : `${b.trim()}^{${n}}`),
}
const PLAIN: Style = {
  sqrt: (r) => `√${r}`, frac: (n, d, sum) => `${sum ? `(${n})` : n}/${/^[\dπe]+$/.test(d) ? d : `(${d})`}`, pi: 'π', pow: (b, n) => (n === 1 ? b : `${b}^${n}`),
}
/** Re-parseable source, used when an exact result is inserted back into an expression. */
const SOURCE: Style = {
  sqrt: (r) => `sqrt(${r})`, frac: (n, d) => `(${n})/(${d})`, pi: '*π', pow: (b, n) => (n === 1 ? b : `${b}^${n}`),
}

function render(x: Exact, st: Style): string {
  if (isZero(x)) return '0'
  const ts = ordered(x)
  const den = ts.reduce((l, t) => (l * t.q.d) / gcd(l, t.q.d), ONE)
  const minP = Math.min(0, ...ts.map((t) => t.p))
  const minK = Math.min(0, ...ts.map((t) => t.k))
  const symbols = (p: number, k: number) => (p > 0 ? st.pow(st.pi, p) : '') + (k > 0 ? st.pow(st === SOURCE ? '*e' : 'e', k) : '')
  const clean = (s: string) => s.replace(/^\*/, '')
  const body = ts.map((t, i) => {
    const c = (t.q.n * den) / t.q.d
    const syms = (t.r !== ONE ? (st === SOURCE ? '*' : '') + st.sqrt(t.r) : '') + symbols(t.p - minP, t.k - minK)
    const mag = c === ONE && syms ? clean(syms) : `${c}${syms}`
    return (t.q.s < 0n ? '-' : i ? '+' : '') + mag
  }).join('')
  const bottom = symbols(-minP, -minK)
  if (den === ONE && !bottom) return body
  const d = den === ONE ? clean(bottom) : `${den}${bottom}`
  return ts.length === 1 && body.startsWith('-') ? `-${st.frac(body.slice(1), d, false)}` : st.frac(body, d, ts.length > 1)
}

export const toLatex = (x: Exact): string => render(x, LATEX)
export const toPlain = (x: Exact): string => render(x, PLAIN)
export const toSource = (x: Exact): string => render(x, SOURCE)

/** Integers and terminating decimals look the same either way, so S↔D has nothing to toggle. */
export const isInteger = (x: Exact): boolean => asFraction(x)?.d === ONE

/** False for "fractions" that are really decimals in disguise, such as 123457/1000000. */
export const isPresentable = (x: Exact): boolean => x.terms.every((t) => t.q.d <= 100_000n)
