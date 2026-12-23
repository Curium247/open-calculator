import { unparen, walk, type Node } from './ast'
import type { Diagnostic } from './errors'
import type { AngleMode } from './exact'
import { freeVars, TRIG } from './names'

const DEGREE_LOOKING = new Set([15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180, 210, 225, 240, 270, 300, 315, 330, 360])

/** Legal expressions that probably do not mean what the student intended. */
export function sanityWarnings(root: Node, angle: AngleMode, src: string): Diagnostic[] {
  const out: Diagnostic[] = []
  walk(root, (n) => {
    if (n.type === 'call' && TRIG.has(n.fn) && n.args[0]) {
      const a = unparen(n.args[0])
      if (angle === 'RAD' && a.type === 'num' && DEGREE_LOOKING.has(a.value)) {
        out.push({
          severity: 'warning', code: 'RAD_LOOKS_DEG', span: n.span, params: { value: a.raw, fn: n.fn },
          fixes: [
            { labelKey: 'toDeg', action: { type: 'angle', mode: 'DEG' } },
            { labelKey: 'insertDeg', params: { value: a.raw }, action: { type: 'replace', start: a.span.end, end: a.span.end, text: '°' } },
          ],
        })
      }
      let hasPi = false
      walk(a, (x) => { if (x.type === 'var' && x.name === 'π') hasPi = true })
      if (angle === 'DEG' && hasPi) {
        out.push({ severity: 'warning', code: 'DEG_LOOKS_RAD', span: n.span, params: { fn: n.fn }, fixes: [{ labelKey: 'toRad', action: { type: 'angle', mode: 'RAD' } }] })
      }
    }
    if (angle !== 'RAD' && n.type === 'call' && ['deriv', 'int', 'lim'].includes(n.fn)) {
      const name = n.args[1]?.type === 'var' ? n.args[1].name : ''
      let trig = false
      walk(n.args[0], (x) => { if (x.type === 'call' && TRIG.has(x.fn) && freeVars(x).has(name)) trig = true })
      if (trig) out.push({ severity: 'warning', code: 'CALCULUS_IN_DEG', span: n.span, params: {}, fixes: [{ labelKey: 'toRad', action: { type: 'angle', mode: 'RAD' } }] })
    }
    if (n.type === 'bin' && (n.op === '+' || n.op === '-') && n.r.type === 'percent') {
      out.push({
        severity: 'warning', code: 'PERCENT_OF', span: n.r.span, fixes: [],
        params: { pct: src.slice(n.r.span.start, n.r.span.end), base: src.slice(n.l.span.start, n.l.span.end) },
      })
    }
  })
  return out
}

/** Extra checks that only make sense when the expression is about to be plotted. */
export function plotWarnings(root: Node, angle: AngleMode, sliderNames: ReadonlySet<string>): Diagnostic[] {
  const out: Diagnostic[] = []
  let trigOfX = false
  walk(root, (n) => {
    if (n.type === 'call' && TRIG.has(n.fn) && [...freeVars(n)].some((v) => ['x', 't', 'θ'].includes(v))) trigOfX = true
  })
  if (trigOfX && angle !== 'RAD') {
    out.push({ severity: 'warning', code: 'PLOT_IN_DEG', span: root.span, params: {}, fixes: [{ labelKey: 'toRad', action: { type: 'angle', mode: 'RAD' } }] })
  }
  const free = [...freeVars(root)].filter((v) => !sliderNames.has(v))
  if (root.type !== 'rel' && root.type !== 'chain' && root.type !== 'tuple' && root.type !== 'list' && free.length === 0) {
    out.push({
      severity: 'warning', code: 'CONSTANT_PLOT', span: root.span, params: {},
      fixes: [{ labelKey: 'addYEquals', action: { type: 'replace', start: 0, end: 0, text: 'y = ' } }],
    })
  }
  return out
}
