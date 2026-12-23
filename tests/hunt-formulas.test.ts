import { beforeEach, describe, expect, it } from 'vitest'
import { bidi } from '@/components/formulas/bidi'
import { solveFor, type Answer } from '@/components/formulas/solve'
import { FORMULAS, formulaLatex, formulaTemplate, searchFormulas } from '@/data/bagrutFormulas'
import { convert, UNITS, type UnitKind } from '@/data/units'
import { evaluateLine } from '@/engine/calc'
import { CalcError } from '@/engine/errors'
import { emptyEnv, isComplex } from '@/engine/evaluate'
import type { AngleMode } from '@/engine/exact'
import { formatNumber } from '@/engine/format'
import { parse } from '@/engine/parser'
import { asFormula, useFormulas } from '@/store/formulas'

const byId = (id: string) => FORMULAS.find((f) => f.id === id)!
const ask = (id: string, unknown: string, given: Record<string, string>, angle: AngleMode = 'DEG'): Answer => solveFor(byId(id), unknown, given, emptyEnv({ angle }))
/** The solutions, or the reason there are none. */
const solve = (id: string, unknown: string, given: Record<string, string>, angle: AngleMode = 'DEG'): number[] | string => {
  try {
    const a = ask(id, unknown, given, angle)
    return a.kind === 'solved' ? a.result.solutions.map((s) => Number(s.value.toPrecision(9))) : a.kind === 'bad' ? `${a.name}:${a.need}` : 'any'
  } catch (e) {
    if (e instanceof CalcError) return e.code
    throw e
  }
}

describe('triangles', () => {
  it('law of sines drops the second angle when the triangle has no room for it', () => {
    expect(solve('law-of-sines', 'β', { a: '10', α: '60', b: '5' })).toEqual([25.6589063])
    const a = ask('law-of-sines', 'β', { a: '10', α: '60', b: '5' })
    const steps = a.kind === 'solved' ? a.result.steps : []
    expect(steps.at(-1)!.latex).not.toContain('154')
    expect(steps.map((s) => s.key)).not.toContain('supplement')
    expect(steps.map((s) => s.key)).toContain('rejected')
  })
  it('law of sines keeps both angles when both triangles exist', () => {
    expect(solve('law-of-sines', 'β', { a: '5', α: '30', b: '7' })).toEqual([44.427004, 135.572996])
    expect((solve('law-of-sines', 'β', { a: '50', α: '30', b: '70' }, 'GRAD') as number[]).length).toBe(2)
  })
  it('equal sides give one angle, not a flat triangle', () => {
    for (const [angle, α] of [['DEG', '30'], ['RAD', 'π/6'], ['GRAD', '40']] as const) expect(solve('law-of-sines', 'β', { a: '5', α, b: '5' }, angle)).toHaveLength(1)
  })
  it('refuses two angles that already fill the triangle', () => expect(solve('law-of-sines', 'a', { b: '10', β: '100', α: '100' })).toBe('NO_SOLUTION'))
  it('never offers a side of length 0', () => {
    expect(solve('law-of-cosines', 'a', { c: '5', b: '5', γ: '60' })).toEqual([5])
    expect(solve('pythagoras', 'a', { b: '5', c: '5' })).toBe('NO_SOLUTION')
  })
  it('refuses sides and angles no triangle has', () => {
    expect(solve('pythagoras', 'c', { a: '-3', b: '4' })).toBe('a:above')
    expect(solve('law-of-cosines', 'c', { a: '3', b: '4', γ: '270' })).toBe('γ:inside')
    expect(solve('sin-ratio', 'a', { α: '150', c: '10' })).toBe('α:inside')
    expect(solve('law-of-cosines', 'c', { a: '3', b: '4', γ: '2' }, 'RAD')).toHaveLength(1)
  })
  it('Heron takes the three sides, so the half perimeter cannot contradict them', () => {
    expect(solve('heron', 'S', { a: '5', b: '6', c: '7' })).toEqual([Number((6 * Math.sqrt(6)).toPrecision(9))])
    expect(solve('heron', 'S', { a: '1', b: '2', c: '10' })).toMatch(/NEG_ROOT|NO_SOLUTION/)
    // Area 6 with sides 3 and 4: right-angled only.
    expect(solve('heron', 'c', { S: '6', a: '3', b: '4' })).toEqual([5])
    const two = solve('heron', 'c', { S: '5', a: '3', b: '4' }) as number[]
    expect(two).toHaveLength(2)
    expect(formulaLatex(byId('heron'))).toContain('p(p-a)(p-b)(p-c)')
    expect(byId('heron').vars.map((v) => v.name)).not.toContain('p')
  })
})

describe('angles that may lie on the end of the range', () => {
  it('a horizontal line has inclination 0', () => {
    for (const a of ['DEG', 'RAD', 'GRAD'] as const) expect(solve('slope-angle', 'α', { m: '0' }, a)).toEqual([0])
    expect(solve('slope-angle', 'm', { α: '0' })).toEqual([0])
    expect(solve('slope-angle', 'α', { m: '-1' })).toEqual([135])
  })
  it('parallel vectors make 0° or 180°', () => {
    expect(solve('vector-angle', 'θ', { D: '12', U: '3', V: '4' })).toEqual([0])
    expect(solve('vector-angle', 'θ', { D: '-12', U: '3', V: '4' })).toEqual([180])
    expect(solve('vector-angle', 'θ', { D: '-12', U: '3', V: '4' }, 'RAD')).toEqual([3.14159265])
    expect(solve('vector-angle', 'D', { θ: '180', U: '3', V: '4' })).toEqual([-12])
  })
})

describe('values a quantity cannot have', () => {
  it.each([
    ['geometric-infinite', 'S', { a_1: '8', q: '2' }, 'q:inside'], ['geometric-infinite', 'q', { S: '1', a_1: '2' }, 'NO_SOLUTION'],
    ['arithmetic-term', 'a_n', { a_1: '3', n: '2.5', d: '4' }, 'n:whole'], ['arithmetic-term', 'a_n', { a_1: '3', n: '0', d: '4' }, 'n:whole'],
    ['union', 'U', { A: '1.4', B: '0.4', I: '0.2' }, 'A:between'], ['union', 'U', { A: '0.5', B: '0.4', I: '0.45' }, 'NO_SOLUTION'], ['union', 'I', { A: '0.5', B: '0.4', U: '0.4' }, 'NO_SOLUTION'],
    ['bayes', 'P', { L: '0.1', A: '0.9', B: '0.9' }, 'NO_SOLUTION'], ['conditional', 'P', { I: '0.5', B: '0.4' }, 'NO_SOLUTION'],
    ['tangent-secant', 'm', { t: '6', s: '5' }, 'NO_SOLUTION'], ['inscribed-angle', 'β', { α: '200' }, 'α:inside'],
    ['change-of-base', 'b', { x: '1', y: '5' }, 'NO_SOLUTION'], ['change-of-base', 'b', { x: '0', y: '5' }, 'NO_SOLUTION'], ['change-of-base', 'x', { b: '-2', y: '3' }, 'b:above'],
    ['growth-decay', 'M_t', { M_0: '500', q: '-2', t: '3' }, 'q:above'], ['z-score', 'z', { x: '3', μ: '3', σ: '0' }, 'σ:above'],
  ] as const)('%s for %s from %o gives %s', (id, u, given, want) => expect(solve(id, u, given)).toBe(want))
  it('still accepts values on a boundary that is allowed', () => {
    expect(solve('union', 'U', { A: '0.5', B: '0.4', I: '0.4' })).toEqual([0.5])
    expect(solve('conditional', 'P', { I: '0', B: '0.4' })).toEqual([0])
    expect(solve('arc-length', 'l', { r: '1', α: '360' })).toEqual([6.28318531])
  })
})

describe('the solver form', () => {
  it('says when every value fits instead of blaming a division by zero or listing a few', () => {
    expect(solve('linear-equation', 'x', { a: '0', b: '3', c: '3' })).toBe('any')
    expect(solve('arithmetic-term', 'd', { a_n: '5', a_1: '5', n: '1' })).toBe('any')
    expect(solve('geometric-sum', 'q', { S_n: '5.3', a_1: '5.3', n: '1' })).toBe('any')
    expect(solve('arithmetic-sum', 'n', { S_n: '0', a_1: '0', d: '0' })).toBe('any')
    expect(solve('linear-equation', 'x', { a: '0', b: '3', c: '4' })).toBe('NO_SOLUTION')
    expect(solve('linear-equation', 'x', { a: '2', b: '3', c: '3' })).toEqual([0])
  })
  it('reads pasted typography and names the real problem in a half-typed value', () => {
    expect(solve('pythagoras', 'c', { a: '3²', b: '12' })).toEqual([15])
    expect(solve('linear-equation', 'x', { a: '2', b: '–3', c: '13' })).toEqual([8])
    expect(solve('pythagoras', 'c', { a: '3+', b: '4' })).toBe('TRAILING_OPERATOR')
    expect(solve('pythagoras', 'c', { a: '5=5', b: '4' })).toBe('SYNTAX')
  })
  it('counts large selections without a factorial overflow', () => {
    expect(solve('combinations', 'C', { n: '200', k: '3' })).toEqual([1313400])
    expect(solve('combinations', 'k', { C: '35', n: '7' })).toEqual([3, 4])
    expect(solve('combinations', 'n', { C: '35', k: '3' })).toEqual([7])
    expect(solve('combinations', 'C', { n: '3', k: '5' })).toBe('COMB_DOMAIN')
  })
})

describe('answers near a limit', () => {
  it.each([
    ['growth-decay', 'q', { M_t: '3.01*10^23', M_0: '6.02*10^23', t: '1' }, [0.5]], ['growth-decay', 'q', { M_t: '2*10^14', M_0: '10^14', t: '1' }, [2]],
    ['similarity-area', 'k', { 0: '4*10^15', 1: '10^15' }, [2]], ['sin-ratio', 'α', { a: '3*10^15', c: '6*10^15' }, [30]],
    ['law-of-sines', 'β', { a: '5*10^15', α: '30', b: '5*10^15' }, [30]], ['geometric-infinite', 'q', { S: '2*10^14', a_1: '10^14' }, [0.5]],
    ['thales', 'a', { b: '2', c: '10^15', d: '2*10^15' }, [1]], ['law-of-cosines', 'a', { b: '5*10^15', c: '5*10^15', γ: '60' }, [5e15]],
    ['pythagoras', 'c', { a: '3*10^(-20)', b: '4*10^(-20)' }, [5e-20]], ['linear-equation', 'x', { a: '10^(-20)', b: '1', c: '1' }, [0]],
  ] as [string, string, Record<string, string>, number[]][])('%s for %s with very large or small inputs', (id, u, given, want) => {
    const names = byId(id).vars.map((v) => v.name).filter((n) => n !== u)
    const got = solve(id, u, '0' in given ? Object.fromEntries(names.map((n, i) => [n, given[i]])) : given)
    expect(got).toEqual(want)
  })
  it('tiny axes of an ellipse and a hyperbola', () => {
    // 3²/5² + y²/b² = 1 with y = 4 gives b = 5; the hyperbola 5²/3² − y²/b² = 1 with y = 4 gives b = 3.
    const e = solve('ellipse', 'b', { x: '3*10^(-9)', a: '5*10^(-9)', y: '4*10^(-9)' }) as number[]
    expect(e[0] * 1e9).toBeCloseTo(5, 6)
    const h = solve('hyperbola', 'b', { x: '5*10^(-9)', a: '3*10^(-9)', y: '4*10^(-9)' }) as number[]
    expect(h[0] * 1e9).toBeCloseTo(3, 6)
  })
  it('agrees with scaling: sizes in other units give the same shape', () => {
    // Multiplying every length by 10^15 or 10^−9 changes no angle and scales every side.
    for (const k of ['10^15', '10^(-9)', '10^6']) for (const [a, b, g] of [[3, 4, 90], [7, 5, 60], [5, 5, 60], [2, 9, 135]]) {
      const c = (solve('law-of-cosines', 'c', { a: `${a}*${k}`, b: `${b}*${k}`, γ: String(g) }) as number[])[0]
      const one = Math.sqrt(a * a + b * b - 2 * a * b * Math.cos((g * Math.PI) / 180))
      expect(c / Number(evaluateLine(k, emptyEnv()).outcome.kind === 'value' ? (evaluateLine(k, emptyEnv()).outcome as { value: number }).value : NaN)).toBeCloseTo(one, 6)
    }
  })
  it('parallel vectors whose lengths are roots', () => {
    expect(solve('vector-angle', 'θ', { D: '13', U: 'sqrt(13)', V: 'sqrt(13)' })).toEqual([0])
    expect(solve('vector-angle', 'θ', { D: '-61', U: 'sqrt(61)', V: 'sqrt(61)' })).toEqual([180])
    for (const angle of ['DEG', 'RAD', 'GRAD'] as const) {
      const half = { DEG: 180, RAD: 3.14159265, GRAD: 200 }[angle]
      for (let x = -4; x <= 4; x++) for (let y = 1; y <= 4; y++) for (const k of [-3, -1, 1, 2]) {
        const n = x * x + y * y
        expect(solve('vector-angle', 'θ', { D: String(k * n), U: `sqrt(${n})`, V: `sqrt(${k * k * n})` }, angle), `${x},${y} times ${k}`).toEqual([k > 0 ? 0 : half])
      }
    }
  })
  it('right angles hidden by rounding give one angle, not none or two', () => {
    for (let k = 1; k <= 40; k++) {
      expect(solve('law-of-sines', 'β', { a: `${k}*sqrt(3)`, α: '60', b: `${2 * k}` }), String(k)).toEqual([90])
      expect(solve('law-of-cosines', 'γ', { a: `sqrt(${k})`, b: '3', c: `sqrt(${k + 9})` }), String(k)).toEqual([90])
    }
  })
  it('lengths copied with ten digits still give parallel vectors', () => {
    expect(solve('vector-angle', 'θ', { D: '13', U: '3.605551275', V: '3.605551275' })).toEqual([0])
    expect(solve('vector-angle', 'θ', { D: '-13', U: '3.605551275', V: '3.605551275' })).toEqual([180])
    expect(solve('vector-angle', 'θ', { D: '13', U: '3.6055', V: '3.6055' })).toBe('INV_TRIG_DOMAIN')
  })
  it('still finds the angle between vectors that are not parallel', () => {
    expect(solve('vector-angle', 'θ', { D: '6', U: '3', V: '4' })).toEqual([60])
    expect(solve('vector-angle', 'θ', { D: '0', U: '3', V: '4' })).toEqual([90])
    expect(solve('vector-angle', 'θ', { D: '13', U: '3', V: '4' })).toBe('INV_TRIG_DOMAIN')
    // cos θ = 1 − 1/20000, about 0.57°
    expect((solve('vector-angle', 'θ', { D: '19999', U: '1', V: '20000' }) as number[])[0]).toBeCloseTo((Math.acos(0.99995) * 180) / Math.PI, 6)
  })
  it('a ratio of 0 is refused, and 0 as an answer for it too', () => {
    expect(solve('geometric-term', 'n', { a_n: '0', a_1: '5', q: '0' })).toBe('q:nonzero')
    expect(solve('geometric-term', 'q', { a_n: '0', a_1: '5', n: '3' })).toBe('NO_SOLUTION')
    expect(solve('geometric-term', 'a_n', { a_1: '5', q: '-2', n: '4' })).toEqual([-40])
  })
  it('reads 1e-7 as a power of ten', () => {
    expect(solve('linear-equation', 'x', { a: '1', b: '0', c: '-1e-7' })).toEqual([-1e-7])
    expect(solve('linear-equation', 'x', { a: '1', b: '0', c: '2e' })).toEqual([Number((2 * Math.E).toPrecision(9))])
  })
})

describe('a slip such as k = 10^11 does not hang the page', () => {
  const quick = (run: () => unknown) => { const t = performance.now(); const out = run(); expect(performance.now() - t).toBeLessThan(2000); return out }
  const big = '100000000000'
  it.each([
    ['combinations', 'n', { C: '35', k: big }], ['combinations', 'k', { C: '35', n: '10^12' }], ['binomial', 'n', { P: '0.5', p: '0.5', k: big }],
    ['binomial', 'k', { P: '0.5', p: '0.5', n: big }], ['binomial', 'p', { P: '0.5', k: big, n: '10^12' }],
  ] as const)('%s for %s', (id, u, given) => { expect(quick(() => solve(id, u, given))).toMatch(/NO_SOLUTION|OVERFLOW/) })
  it('says that the number itself is too large', () => {
    expect(quick(() => solve('combinations', 'C', { n: '10^12', k: big }))).toBe('OVERFLOW')
    expect(quick(() => solve('binomial', 'P', { n: '10^12', k: big, p: '0.5' }))).toBe('OVERFLOW')
  })
  it('own formulas too', () => {
    const f = asFormula({ id: 'my-1', title: 't', note: '', equation: 'C = nCr(n, k)', levels: [], tags: [] })
    quick(() => { try { solveFor(f, 'n', { C: '35', k: big }, emptyEnv()) } catch (e) { expect(e).toBeInstanceOf(CalcError) } })
  })
  it('large selections that do fit are unchanged', () => {
    expect(solve('combinations', 'C', { n: '10^12', k: '2' })).toEqual([Number((1e12 * (1e12 - 1) / 2).toPrecision(9))])
    expect(solve('combinations', 'C', { n: '1000', k: '500' })).toEqual([2.70288241e299])
  })
})

describe('a whole number is found again from the result it gave', () => {
  let seed = 20261
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1))
  const pick = <T,>(...xs: T[]): T => xs[int(0, xs.length - 1)]
  const dec = (lo: number, hi: number, d = 2) => Number((lo + r() * (hi - lo)).toFixed(d))
  /** Written out here, apart from the app: multiply up in an order that neither overflows nor underflows early. */
  const binomial = (n: number, k: number, p: number) => {
    if (k < 0 || k > n) return 0
    let out = 1, ps = k, qs = n - k
    for (let i = 1; i <= Math.min(k, n - k); i++) { out *= (n - Math.min(k, n - k) + i) / i; while (out > 1 && (ps || qs)) { if (ps) { out *= p; ps-- } if (qs) { out *= 1 - p; qs-- } } }
    while (ps--) out *= p
    while (qs-- > 0) out *= 1 - p
    return out
  }
  const choose = (n: number, k: number) => { if (k < 0 || k > n) return 0; let out = 1; for (let i = 1; i <= Math.min(k, n - k); i++) out = (out * (n - Math.min(k, n - k) + i)) / i; return out }
  /** With an exponent when digits before the point were left out, as the app shows it: a plain whole number means exactly that number. */
  const typed = (x: number, digits: number) => {
    const y = Number(x.toPrecision(digits)), plain = String(y)
    const t = y !== x && Number.isInteger(y) ? y.toExponential(digits - 1) : plain
    return t.replace(/e([+-]?\d+)$/, (_, e) => `*10^(${Number(e)})`)
  }
  type V = Record<string, number>
  const N = () => pick(int(1, 12), int(1, 60), int(60, 1000), int(1000, 4000))
  const cases: Record<string, { unknowns: string[]; out: string; make: () => V; f: (v: V) => number }> = {
    mean: { unknowns: ['n'], out: 'M', make: () => ({ n: N(), S: dec(1, 5000) }), f: (v) => v.S / v.n },
    binomial: {
      unknowns: ['k', 'n'], out: 'P', f: (v) => binomial(v.n, v.k, v.p),
      make: () => {
        const n = pick(int(1, 12), int(12, 120), int(120, 900)), p = pick(dec(0.05, 0.95), 0.99, 0.999, 0.01, 0.5, 0.7, 0.9)
        // Around the likely values, where a student works, and sometimes anywhere.
        const k = r() < 0.8 ? Math.round(n * p + (r() - 0.5) * 6 * Math.sqrt(n * p * (1 - p))) : int(0, n)
        return { n, p, k: Math.min(n, Math.max(0, k)) }
      },
    },
    combinations: { unknowns: ['k', 'n'], out: 'C', make: () => { const n = pick(int(1, 12), int(12, 200), int(200, 400), int(5000, 20000)); return { n, k: n > 400 ? int(1, 4) : int(0, n) } }, f: (v) => choose(v.n, v.k) },
    'arithmetic-term': { unknowns: ['n'], out: 'a_n', make: () => ({ n: N(), a_1: dec(-50, 50), d: pick(dec(-9, 9), 0.01, -0.01) }), f: (v) => v.a_1 + (v.n - 1) * v.d },
    'arithmetic-sum': { unknowns: ['n'], out: 'S_n', make: () => ({ n: N(), a_1: dec(-50, 50), d: dec(-9, 9) }), f: (v) => (v.n * (2 * v.a_1 + (v.n - 1) * v.d)) / 2 },
    'binomial-mean': { unknowns: ['n'], out: 'μ', make: () => ({ n: N(), p: pick(dec(0.05, 0.95), 0.999, 0.001) }), f: (v) => v.n * v.p },
    'sum-squares': { unknowns: ['n'], out: 'S', make: () => ({ n: N() }), f: (v) => (v.n * (v.n + 1) * (2 * v.n + 1)) / 6 },
    'arithmetic-sum-ends': { unknowns: ['n'], out: 'S_n', make: () => ({ n: N(), a_1: dec(-50, 50), a_n: dec(-50, 50) }), f: (v) => (v.n * (v.a_1 + v.a_n)) / 2 },
    'geometric-term': { unknowns: ['n'], out: 'a_n', make: () => ({ n: int(1, 90), a_1: dec(1, 50), q: pick(dec(1.1, 5), dec(0.1, 0.9), dec(-5, -1.1), 1.01) }), f: (v) => v.a_1 * v.q ** (v.n - 1) },
    'geometric-sum': { unknowns: ['n'], out: 'S_n', make: () => ({ n: int(1, 60), a_1: dec(1, 50), q: pick(dec(1.1, 5), dec(0.1, 0.9), dec(-5, -1.1), 1.01) }), f: (v) => (v.a_1 * (v.q ** v.n - 1)) / (v.q - 1) },
  }
  const whole = FORMULAS.filter((f) => f.equation && f.vars.some((v) => v.integer))
  it('covers every formula with a whole-number unknown', () => expect(whole.map((f) => f.id).sort()).toEqual(Object.keys(cases).sort()))
  it.each(whole.map((f) => f.id))('%s', (id) => {
    const f = byId(id)
    const c = cases[id]
    let checkedCount = 0
    for (let i = 0; i < (id === 'combinations' ? 15 : 40); i++) {
      const v: V = c.make()
      const result = c.f(v)
      // Powers below about 10^-308 are 0 for the machine, so the form cannot work out such a P in the first place.
      if (id === 'binomial' && (v.p ** v.k < 1e-290 || (1 - v.p) ** (v.n - v.k) < 1e-290)) continue
      if (!Number.isFinite(result) || Math.abs(result) < 1e-290 || Math.abs(result) > 1e290) continue
      for (const digits of [10, 8]) for (const u of c.unknowns) {
        const shown = typed(result, digits)
        // Copied digits that a neighbouring number gives too cannot lead back to one answer.
        if ([-2, -1, 1, 2].some((s) => typed(c.f({ ...v, [u]: v[u] + s }), digits) === shown)) continue
        const given = Object.fromEntries(f.vars.filter((w) => w.name !== u).map((w) => [w.name, w.name === c.out ? shown : String(v[w.name])]))
        const got = solve(id, u, given)
        expect(got, `${u} from ${JSON.stringify(given)}`).toBeInstanceOf(Array)
        expect(got, `${u} from ${JSON.stringify(given)}`).toContain(v[u])
        checkedCount++
      }
    }
    expect(checkedCount).toBeGreaterThan(30)
  }, 30000)
  it.each([[200, 0.99, '0.090219702', 196], [400, 0.9, '0.06635047', 360], [120, 0.999, '0.886867188', 120], [1000, 0.7, '0.027521', 700], [200, 0.5, '7.4*10^(-19)', 0]] as const)('binomial n = %s, p = %s, P = %s', (n, p, P, k) => {
    const got = solve('binomial', 'k', { n: String(n), p: String(p), P })
    if (k) expect(got).toContain(k)
    // Far smaller than the old fixed tolerance, which made 0, 1, 2 and 3 all "right".
    else expect(got).not.toContain(0)
  })
  it('an exact result moved by 1 or 2 has no solution', () => {
    // C(49, 6) is 13983816, the lottery.
    expect(solve('combinations', 'n', { C: '13983816', k: '6' })).toEqual([49])
    expect(solve('combinations', 'n', { C: '13983817', k: '6' })).toBe('NO_SOLUTION')
    expect(solve('binomial-mean', 'n', { μ: '1000000.05', p: '0.5' })).toBe('NO_SOLUTION')
    expect(solve('arithmetic-term', 'n', { a_n: '30000001', a_1: '0', d: '10000' })).toBe('NO_SOLUTION')
    const make: [string, string, string, () => V, (v: V) => number][] = [
      ['combinations', 'C', 'n', () => { const k = int(2, 9); return { k, n: int(k + 4, [0, 0, 5000, 5000, 3000, 900, 300, 150, 100, 80][k]) } }, (v) => choose(v.n, v.k)],
      ['combinations', 'C', 'k', () => { const n = int(20, 50); return { n, k: int(3, n - 3) } }, (v) => choose(v.n, v.k)],
      ['sum-squares', 'S', 'n', () => ({ n: int(5, 90000) }), (v) => (v.n * (v.n + 1) * (2 * v.n + 1)) / 6],
      ['arithmetic-sum', 'S_n', 'n', () => ({ n: int(5, 90000), a_1: int(1, 50), d: int(3, 40) }), (v) => (v.n * (2 * v.a_1 + (v.n - 1) * v.d)) / 2],
    ]
    for (const [id, out, u, vars, f] of make) for (let i = 0; i < 25; i++) {
      const v = vars(), exactly = f(v)
      expect(Number.isSafeInteger(exactly), id).toBe(true)
      const others = Object.fromEntries(Object.keys(v).filter((k) => k !== u).map((k) => [k, String(v[k])]))
      expect(solve(id, u, { ...others, [out]: String(exactly) }), `${id} ${JSON.stringify(v)}`).toContain(v[u])
      for (const by of [-2, -1, 1, 2]) expect(solve(id, u, { ...others, [out]: String(exactly + by) }), `${id} ${JSON.stringify(v)} moved by ${by}`).toBe('NO_SOLUTION')
    }
  }, 30000)
  it('a rounded result fits as far as its last digit goes', () => {
    expect(solve('combinations', 'n', { C: '1.3984*10^7', k: '6' })).toEqual([49])
    expect(solve('combinations', 'n', { C: '1.3983*10^7', k: '6' })).toBe('NO_SOLUTION')
    expect(solve('binomial', 'k', { P: '0.0902', n: '200', p: '0.99' })).toEqual([196])
    expect(solve('binomial', 'k', { P: '9.02%', n: '200', p: '0.99' })).toEqual([196])
    expect(solve('binomial', 'k', { P: '0.0904', n: '200', p: '0.99' })).toBe('NO_SOLUTION')
    expect(solve('mean', 'n', { M: '1/3', S: '4' })).toEqual([12])
    // Other numbers are meant as typed: with d = 0.5 the terms are 100 and 100.5.
    expect(solve('arithmetic-term', 'n', { a_n: '100.2', a_1: '3', d: '0.5' })).toBe('NO_SOLUTION')
    // 2^(1/10), copied with ten digits
    expect(solve('geometric-term', 'n', { a_n: '200', a_1: '100', q: '1.071773463' })).toEqual([11])
  })
  it('results pasted with every digit still fit, and very long whole numbers are compared exactly', () => {
    expect(solve('binomial-mean', 'n', { μ: '0.30000000000000004', p: '0.1' })).toEqual([3])
    expect(solve('mean', 'n', { M: '0.6666666666666666', S: '2' })).toEqual([3])
    expect(solve('binomial', 'n', { P: '0.31104000000000004', k: '2', p: '0.4' })).toEqual([6])
    // C(102, 12), worked out with whole numbers of any length
    const c = Array.from({ length: 12 }, (_, i) => BigInt(i + 1)).reduce((n, i) => (n * (90n + i)) / i, 1n)
    expect(solve('combinations', 'n', { C: String(c), k: '12' })).toEqual([102])
    for (const by of [-2n, -1n, 1n, 2n]) expect(solve('combinations', 'n', { C: String(c + by), k: '12' })).toBe('NO_SOLUTION')
  })
  it('whole numbers above 2^53, typed in full, are read digit by digit', () => {
    // Grains on the chessboard: 2^63 on the last square, 2^64 - 1 altogether.
    expect(solve('geometric-term', 'n', { a_n: '9223372036854775808', a_1: '1', q: '2' })).toEqual([64])
    expect(solve('geometric-sum', 'n', { S_n: '18446744073709551615', a_1: '1', q: '2' })).toEqual([64])
    expect(solve('geometric-term', 'n', { a_n: '12157665459056928801', a_1: '1', q: '3' })).toEqual([41])
    expect(solve('combinations', 'n', { C: '118264581564861424', k: '30' })).toEqual([60])
    for (const q of [2n, 3n, 5n, 10n, -2n]) for (const a of [1n, 3n]) for (const n of [40n, 55n, 90n]) {
      const term = a * q ** (n - 1n), sum = (a * (q ** n - 1n)) / (q - 1n), given = { a_1: String(a), q: String(q) }
      expect(solve('geometric-term', 'n', { ...given, a_n: String(term) }), `${term}`).toEqual([Number(n)])
      expect(solve('geometric-sum', 'n', { ...given, S_n: String(sum) }), `${sum}`).toEqual([Number(n)])
      for (const by of [-2n, -1n, 1n, 2n]) if (term > 100n || term < -100n) expect(solve('geometric-term', 'n', { ...given, a_n: String(term + by) }), `${term} moved by ${by}`).toBe('NO_SOLUTION')
    }
  })
  it('a short decimal is not a rounded one when the exact result is short as well', () => {
    // a_34 = 10.25, a_3 = 3.12, 15 · 0.15 = 2.25
    expect(solve('arithmetic-term', 'n', { a_n: '10.2', a_1: '2', d: '0.25' })).toBe('NO_SOLUTION')
    expect(solve('arithmetic-term', 'n', { a_n: '10.2', a_1: '4/2', d: '1/4' })).toBe('NO_SOLUTION')
    expect(solve('arithmetic-term', 'n', { a_n: '10.25', a_1: '2', d: '0.25' })).toEqual([34])
    expect(solve('arithmetic-term', 'n', { a_n: '3.1', a_1: '3', d: '0.06' })).toBe('NO_SOLUTION')
    expect(solve('binomial-mean', 'n', { μ: '2.3', p: '0.15' })).toBe('NO_SOLUTION')
    // 10/33 never ends, and 0.324135 is usually given with three or four decimals.
    expect(solve('mean', 'n', { M: '0.303', S: '10' })).toEqual([33])
    for (const P of ['0.3241', '0.324', '32.4%']) expect(solve('binomial', 'k', { P, n: '6', p: '0.3' })).toEqual([2])
  })
  it('a long number with only zeros after the tenth digit may be a rounded result', () => {
    // 50000 · 1.5^41 = 829299924070.5…, which the calculator shows like this.
    expect(solve('geometric-term', 'n', { a_n: '829299924100', a_1: '50000', q: '1.5' })).toEqual([42])
    // 577840094681.005…: close to a whole number, but not one
    expect(solve('geometric-term', 'n', { a_n: '577840094700', a_1: '64', q: '1.8' })).toEqual([40])
    // But a whole result is always shown in full: 99999999997 is a term here, 100000000000 is not.
    expect(solve('arithmetic-term', 'n', { a_n: '99999999997', a_1: '997', d: '99999999' })).toEqual([1001])
    expect(solve('arithmetic-term', 'n', { a_n: '100000000000', a_1: '997', d: '99999999' })).toBe('NO_SOLUTION')
  })
  it('a stored value counts as a result with ten digits, unless it is whole', () => {
    const stored = (value: number, id: string, u: string, given: Record<string, string>) => {
      try { const a = solveFor(byId(id), u, given, emptyEnv({ vars: { w: value } })); return a.kind === 'solved' ? a.result.solutions.map((s) => s.value) : a.kind } catch (e) { return (e as CalcError).code }
    }
    expect(stored(0.09021970192, 'binomial', 'k', { P: 'w', n: '200', p: '0.99' })).toEqual([196])
    expect(stored(13983816, 'combinations', 'n', { C: 'w', k: '6' })).toEqual([49])
    expect(stored(13983817, 'combinations', 'n', { C: 'w', k: '6' })).toBe('NO_SOLUTION')
  })
  it('a probability of 0 does not mean that every k fits', () => expect(solve('binomial', 'k', { n: '400', p: '0.9', P: '0' })).not.toBe('any'))
  it('0 = 0 for real still means that every value fits', () => {
    expect(solve('arithmetic-term', 'n', { a_n: '0', a_1: '0', d: '0' })).toBe('any')
    expect(solve('combinations', 'n', { C: '1', k: '0' })).toBe('any')
  })
})

describe('displayed identities hold for random numbers', () => {
  const { sin, cos, tan, sqrt, log, abs, atan2, hypot, PI } = Math
  let seed = 11
  const r = (lo = 0.2, hi = 1.4) => { seed = (seed * 16807) % 2147483647; return lo + ((hi - lo) * seed) / 2147483647 }
  const close = (x: number, y: number) => expect(abs(x - y)).toBeLessThan(1e-9 * Math.max(1, abs(x)))
  const d = (f: (x: number) => number, x: number, h = 1e-3) => (8 * (f(x + h) - f(x - h)) - (f(x + 2 * h) - f(x - 2 * h))) / (12 * h)
  const area = (f: (x: number) => number, a: number, b: number) => { let s = f(a) + f(b); for (let i = 1; i < 400; i++) s += (i % 2 ? 4 : 2) * f(a + ((b - a) * i) / 400); return (s * (b - a)) / 1200 }
  /** Checks the LaTeX, so that an edit to the shown formula has to come back here. */
  const shown = (id: string, ...parts: string[]) => { const l = formulaLatex(byId(id)); for (const p of parts) expect(l, id).toContain(p) }
  it('algebra and trigonometry', () => {
    shown('cubes', 'a^{3}\\pm b^{3}=(a\\pm b)(a^{2}\\mp ab+b^{2})'); shown('cos-sum', '\\cos\\alpha\\cos\\beta\\mp\\sin\\alpha\\sin\\beta')
    for (let i = 0; i < 50; i++) {
      const [a, b, c] = [r(), r(), r(2, 5)]
      close((a + b) ** 2, a * a + 2 * a * b + b * b); close((a - b) ** 2, a * a - 2 * a * b + b * b); close(a * a - b * b, (a - b) * (a + b))
      close(a ** 3 + b ** 3, (a + b) * (a * a - a * b + b * b)); close(a ** 3 - b ** 3, (a - b) * (a * a + a * b + b * b)); close(log(a * b) / log(c), log(a) / log(c) + log(b) / log(c))
      close(sin(a) ** 2 + cos(a) ** 2, 1); close(1 + tan(a) ** 2, 1 / cos(a) ** 2)
      for (const s of [1, -1]) { close(sin(a + s * b), sin(a) * cos(b) + s * cos(a) * sin(b)); close(cos(a + s * b), cos(a) * cos(b) - s * sin(a) * sin(b)) }
      close(sin(2 * a), 2 * sin(a) * cos(a)); for (const v of [cos(a) ** 2 - sin(a) ** 2, 2 * cos(a) ** 2 - 1, 1 - 2 * sin(a) ** 2]) close(cos(2 * a), v)
    }
  })
  it('derivatives, integrals and complex numbers', () => {
    const near = (x: number, y: number) => expect(abs(x - y)).toBeLessThan(1e-7 * Math.max(1, abs(x)))
    for (let i = 0; i < 20; i++) {
      const [x, n, a, k] = [r(), r(-2, 3), r(1.5, 4), Math.floor(r(2, 6))]
      near(d((t) => t ** n, x, 1e-3), n * x ** (n - 1)); near(d((t) => a ** t, x), a ** x * log(a)); near(d((t) => log(t) / log(a), x, 1e-4), 1 / (x * log(a)))
      near(d(tan, x, 1e-4), 1 / cos(x) ** 2); near(d(cos, x), -sin(x)); near(d((t) => sin(t) / t, x), (cos(x) * x - sin(x)) / x ** 2)
      near(area((t) => t ** 2.5, x, x + 1), ((x + 1) ** 3.5 - x ** 3.5) / 3.5); near(area((t) => 1 / t, x, x + 1), log((x + 1) / x))
      // De Moivre and the n-th roots, by repeated multiplication.
      const [m, th] = [r(), r(-3, 3)]
      const times = (p: [number, number], q: [number, number]): [number, number] => [p[0] * q[0] - p[1] * q[1], p[0] * q[1] + p[1] * q[0]]
      const power = (p: [number, number], e: number) => Array.from({ length: e }).reduce<[number, number]>((s) => times(s, p), [1, 0])
      const z = power([m * cos(th), m * sin(th)], k); close(z[0], m ** k * cos(k * th)); close(z[1], m ** k * sin(k * th))
      const root = power([m ** (1 / k) * cos((th + 2 * PI) / k), m ** (1 / k) * sin((th + 2 * PI) / k)], k); close(root[0], m * cos(th)); close(root[1], m * sin(th))
      close(atan2(sin(th), cos(th)), th); close(hypot(3 * m, 4 * m), 5 * m); close(sqrt(m) ** 2, m)
    }
  })
  it('Heron and the law of cosines describe the same triangle', () => {
    for (let i = 0; i < 20; i++) {
      const [a, b, g] = [r(1, 9), r(1, 9), r(10, 170)].map((v) => Number(v.toFixed(2)))
      const c = (solve('law-of-cosines', 'c', { a: String(a), b: String(b), γ: String(g) }) as number[])[0]
      const S = (solve('triangle-area-sine', 'S', { a: String(a), b: String(b), γ: String(g) }) as number[])[0]
      close(Number(((solve('heron', 'S', { a: String(a), b: String(b), c: String(c) }) as number[])[0] / S).toFixed(5)), 1)
    }
  })
})

describe('library text', () => {
  it('inserts the n-th root formula so that it works in every angle unit', () => {
    const src = formulaTemplate(byId('roots-of-unity')).replaceAll('{r}', '8').replaceAll('{n}', '3').replaceAll('{θ}', '60').replaceAll('{k}', '1')
    for (const angle of ['DEG', 'RAD', 'GRAD'] as const) {
      const o = evaluateLine(src, emptyEnv({ angle, complex: true })).outcome
      const v = o.kind === 'value' ? o.value : 0
      expect(isComplex(v) && [v.re, v.im].map((x) => x.toFixed(6))).toEqual([(2 * Math.cos((140 * Math.PI) / 180)).toFixed(6), (2 * Math.sin((140 * Math.PI) / 180)).toFixed(6)])
    }
  })
  it('names the slider that really moves the point on the unit circle', () => {
    const f = byId('unit-circle')
    for (const s of Object.keys(f.graph!.sliders!)) { expect(f.desc.en).toContain(`press play on ${s} `); expect(f.desc.he).toContain(`הפעילו את ${s} `) }
  })
  it('shows no English words inside formulas, which both languages share', () => {
    for (const f of FORMULAS) for (const [, word] of formulaLatex(f).matchAll(/\\text\{([^}]*)\}/g)) expect(['Me'], f.id).toContain(word)
  })
  it('never mixes Hebrew letters into the brackets of a probability', () => {
    for (const f of FORMULAS) for (const v of f.vars) if (v.he.startsWith('P(')) expect(v.he, f.id).not.toMatch(/[א-ת]/)
  })
  it('keeps formulas in Hebrew sentences in one left-to-right piece', () => {
    const plain = (s: string) => bidi(s).replace(/\u2066/g, '<').replace(/\u2069/g, '>').replace(/\u00a0/g, ' ')
    expect(plain('מתכנסת רק כאשר |q| < 1.')).toBe('מתכנסת רק כאשר <|q| < 1>.')
    expect(plain('משרעת |a|, מחזור 2π/|b|, הזזה')).toBe('משרעת <|a|>, מחזור <2π/|b|>, הזזה')
    expect(plain('מוקדים (±c, 0) כאשר c² = a² − b² ו־a > b.')).toBe('מוקדים <(±c, 0)> כאשר <c² = a² − b²> ו־<a > b>.')
    expect(plain('(ממוצע שני האמצעיים כאשר n זוגי). שכיח')).toBe('(ממוצע שני האמצעיים כאשר <n> זוגי). שכיח')
    expect(plain('n (זוגי) או (n זוגי)')).toBe('<n> (זוגי) או (<n> זוגי)')
    expect(plain('x – הנעלם')).toBe('<x> – הנעלם')
    expect(bidi('Amplitude |a|, period 2π/|b|')).toBe('Amplitude |a|, period 2π/|b|')
    for (const f of FORMULAS) expect(bidi(f.desc.he).replace(/[\u2066\u2069]/g, '').replace(/\u00a0/g, ' '), f.id).toBe(f.desc.he)
  })
})

describe('search', () => {
  const ids = (q: string) => searchFormulas(FORMULAS, q, null, null).map((f) => f.id)
  it('does not care which hyphen or quote was typed', () => {
    expect(ids('ישר זווית')).toEqual(expect.arrayContaining(ids('ישר-זווית'))); expect(ids('ישר-זווית')).toContain('pythagoras')
    expect(ids('שווה-צלעות')).toEqual(['equilateral']); expect(ids('דה-מואבר')).toEqual(['de-moivre'])
    expect(ids('slope-intercept')).toContain('slope-intercept'); expect(ids('bayes’')).toEqual(['bayes'])
  })
  it('keeps words joined by a hyphen together', () => {
    expect(ids('ה־n')).toContain('geometric-term')
    expect(ids('ה־n').length).toBeLessThan(12)
    expect(ids('ה-n')).toEqual(ids('ה־n'))
  })
  it('finds every factoring identity by its Hebrew name', () => expect(ids('פירוק לגורמים')).toEqual(['square-sum', 'square-difference', 'difference-squares', 'cubes']))
})

describe('own formulas', () => {
  const own = (equation: string) => asFormula({ id: 'my-1', title: 't', note: '', equation, levels: [], tags: [] })
  beforeEach(() => useFormulas.setState({ custom: [] }))
  it('leaves a blank for the base of a logarithm, and none for a running letter', () => {
    expect(formulaTemplate(own('y = log_a(x)'))).toBe('log({x}, {a})')
    expect(formulaTemplate(own('y = log_2(x)'))).toBe('log_2({x})')
    expect(formulaTemplate(own('S = x + sum(x^2, x, 1, n)'))).toBe('{x}+sum(x^2, x, 1, {n})')
  })
  it('does not solve f(x) = … as f times x', () => {
    const f = own('f(x) = x^2 + k')
    expect(f.equation).toBeUndefined()
    expect(f.vars.map((v) => v.name)).toEqual(['x', 'k'])
    expect(Object.keys(f.graph!.sliders!)).toEqual(['k'])
    expect(formulaTemplate(f)).toBe('x^2 + k')
    expect(formulaLatex(f)).toMatch(/^f/)
  })
  it('nor any other function named by one letter', () => {
    for (const [eq, vars, insert] of [['h(t) = 5t', ['t'], '5t'], ['v(t) = v_0 + a t', ['v_0', 'a', 't'], 'v_0 + a t'], ['P(A) = k/n', ['k', 'n'], 'k/n']] as const) {
      const f = own(eq)
      expect(f.equation, eq).toBeUndefined(); expect(f.vars.map((v) => v.name), eq).toEqual(vars); expect(formulaTemplate(f), eq).toBe(insert)
    }
    expect(own('v(x) = 2x').graph!.exprs).toEqual(['y = 2x'])
    // Real products stay solvable.
    expect(own('a(b + c) = d').equation).toBeDefined(); expect(own('a(b) = a + 1').equation).toBeDefined(); expect(own('a(b) = c').equation).toBeDefined()
    expect(own('v(y) = 3y').graph).toBeUndefined(); expect(own('f(x) = 5').graph!.exprs).toEqual(['f(x) = 5'])
  })
  it('a formula for π keeps its letters', () => {
    const f = own('π = C/d')
    expect(f.vars.map((v) => v.name)).toEqual(['C', 'd'])
    const a = solveFor(f, 'C', { d: '10' }, emptyEnv())
    expect(a.kind === 'solved' && a.result.solutions[0].value).toBeCloseTo(31.4159265, 6)
  })
  it('keeps an edit made to a formula that was deleted meanwhile', () => {
    const { save, remove } = useFormulas.getState()
    save({ title: 'one', note: '', equation: 'E = m c', levels: [], tags: [] })
    const { id } = useFormulas.getState().custom[0]
    remove(id)
    save({ id, title: 'two', note: '', equation: 'E = m c^2', levels: [], tags: [] })
    expect(useFormulas.getState().custom.map((c) => c.title)).toEqual(['two'])
    save({ id, title: 'three', note: '', equation: 'E = m c^2', levels: [], tags: [] })
    expect(useFormulas.getState().custom.map((c) => c.title)).toEqual(['three'])
  })
  it('templates of ordinary formulas still parse', () => { for (const f of FORMULAS) expect(parse(formulaTemplate(f)).diagnostics.filter((x) => x.severity === 'error'), f.id).toEqual([]) })
})

describe('units', () => {
  const to = (k: UnitKind, x: number, a: string, b: string) => formatNumber(convert(x, UNITS[k].find((u) => u.id === a)!, UNITS[k].find((u) => u.id === b)!), 10)
  it('known values', () => {
    expect([to('temperature', 32, 'f', 'c'), to('temperature', 212, 'f', 'c'), to('temperature', 0, 'c', 'f'), to('temperature', -40, 'c', 'f'), to('temperature', 0, 'k', 'c'), to('temperature', 32.18, 'f', 'c')]).toEqual(['0', '100', '32', '-40', '-273.15', '0.1'])
    expect([to('angle', 180, 'deg', 'rad'), to('angle', 1, 'turn', 'grad'), to('angle', 1, 'deg', 'arcsec'), to('length', 1, 'mi', 'ft'), to('length', 1, 'yd', 'in'), to('area', 1, 'ha', 'dunam'), to('area', 1, 'acre', 'ft2')]).toEqual(['3.141592654', '400', '3600', '5280', '36', '10', '43560'])
    expect([to('volume', 1, 'gal', 'in3'), to('volume', 1, 'l', 'cm3'), to('speed', 36, 'kmh', 'ms'), to('speed', 1, 'kn', 'kmh'), to('speed', 1, 'mph', 'kmh'), to('time', 1, 'wk', 'h'), to('mass', 1, 'lb', 'oz'), to('mass', 1, 't', 'kg')]).toEqual(['231', '1000', '10', '1.852', '1.609344', '168', '16', '1000'])
  })
  it('round trips', () => {
    for (const list of Object.values(UNITS)) for (const a of list) for (const b of list) for (const x of [1, -7.25, 1234.5]) expect(convert(convert(x, a, b), b, a)).toBeCloseTo(x, 7)
  })
})
