export interface Ticks { major: number; minor: number; label: (v: number) => string }

const decimals = (step: number) => Math.max(0, -Math.floor(Math.log10(step) + 1e-9))

/** Major spacing of 1, 2 or 5 × 10ᵏ, whichever lands nearest the wanted pixel gap. */
export function decimalTicks(unitsPerPixel: number, gap = 84): Ticks {
  const raw = unitsPerPixel * gap
  const p = 10 ** Math.floor(Math.log10(raw))
  const m = raw / p
  const lead = m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10
  const major = lead * p
  const places = decimals(major)
  return {
    major, minor: major / (lead === 2 ? 4 : 5),
    label: (v) => {
      if (Math.abs(v) < major * 1e-6) return '0'
      const a = Math.abs(v)
      const plain = v.toFixed(Math.min(12, places))
      if (a < 1e6 && a >= 1e-4) return plain.replace('-', '−')
      // Enough digits to tell neighbouring ticks apart, however far from the origin.
      const digits = Math.min(15, Math.max(0, Math.floor(Math.log10(a) + 1e-9) - Math.floor(Math.log10(major) + 1e-9)))
      const s = v.toExponential(digits).replace(/(\.\d*?)0+e/, '$1e').replace('.e', 'e').replace('e+', 'e')
      return (plain.length < s.length && places <= 12 ? plain : s).replaceAll('-', '−')
    },
  }
}

/** Fractions and multiples of π for radian axes, or natural divisions of a turn for degree axes. */
export function angleTicks(unitsPerPixel: number, unit: 'DEG' | 'RAD' | 'GRAD', gap = 84): Ticks {
  const half = unit === 'RAD' ? Math.PI : unit === 'DEG' ? 180 : 200
  const want = (unitsPerPixel * gap) / half
  const steps: [number, number, number][] = [[1, 12, 2], [1, 6, 2], [1, 4, 3], [1, 3, 4], [1, 2, 3], [1, 1, 4], [2, 1, 4], [5, 1, 5], [10, 1, 5], [20, 1, 4], [50, 1, 5], [100, 1, 5]]
  const [p, q, split] = want < 1 / 24 || want > 150 ? [0, 1, 1] : steps.reduce((a, b) => (Math.abs(Math.log(b[0] / b[1] / want)) < Math.abs(Math.log(a[0] / a[1] / want)) ? b : a))
  if (!p) return decimalTicks(unitsPerPixel, gap)
  const major = (half * p) / q
  return {
    major, minor: major / split,
    label: (v) => {
      const k = Math.round(v / major) * p
      if (!k) return '0'
      if (unit !== 'RAD') return `${String(Math.round((v + Number.EPSILON) * 100) / 100).replace('-', '−')}${unit === 'DEG' ? '°' : 'ᵍ'}`
      const g = gcd(Math.abs(k), q)
      const [a, b] = [Math.abs(k) / g, q / g]
      return `${k < 0 ? '−' : ''}${a === 1 ? '' : a}π${b === 1 ? '' : `/${b}`}`
    },
  }
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
