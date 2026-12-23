import { unparen, type Node, type Span } from '../ast'
import type { Scope } from '../compile'
import type { AngleMode } from '../exact'
import { freeVars } from '../names'
import { polynomial } from '../solver'
import { emptyEnv } from '../evaluate'

/** What a drag changes: numbers in the equation text, variables behind it, or both. */
export interface Edit { src?: string; vars?: Record<string, number> }
export interface Handle {
  id: string
  x: number
  y: number
  role: 'vertex' | 'center' | 'radius' | 'intercept' | 'slope' | 'point' | 'stretch'
  /** `roundX` differs from `round` when the axes have different scales. */
  drag: (x: number, y: number, round: (v: number) => number, roundX?: (v: number) => number) => Edit
}

/** A number in the template: either a literal, or the name of a variable we may set instead. */
interface Leaf { value: number; name?: string }

const leafOf = (n: Node, scope: Scope, sign = 1): Leaf | null => {
  const u = unparen(n)
  if (u.type === 'neg') return leafOf(u.arg, scope, -sign)
  if (u.type === 'num') return { value: sign * u.value }
  if (u.type === 'var' && sign === 1 && scope[u.name] !== undefined) return { value: scope[u.name], name: u.name }
  return null
}

/** Always plain decimals: "1e-7" typed into an equation would read as 1·e − 7. */
const s = (v: number): string => (v === 0 ? '0' : v.toLocaleString('en-US', { useGrouping: false, maximumSignificantDigits: 10 }))
/** "+3", "-3" or "" for the tail of a sum. */
const plus = (v: number, name?: string): string => (name ? ` + ${name}` : v === 0 ? '' : v < 0 ? ` - ${s(-v)}` : ` + ${s(v)}`)
const minusIn = (axis: string, v: number, name?: string): string => (name ? `(${axis} - ${name})` : v === 0 ? axis : v < 0 ? `(${axis} + ${s(-v)})` : `(${axis} - ${s(v)})`)
const factor = (v: number, name?: string): string => (name ? `${name}*` : v === 1 ? '' : v === -1 ? '-' : s(v))

/** Matches (axis − leaf)² and axis². */
function shiftedSquare(n: Node, axis: string, scope: Scope): Leaf | null {
  const u = unparen(n)
  if (u.type !== 'bin' || u.op !== '^' || u.r.type !== 'num' || u.r.value !== 2) return null
  const b = unparen(u.l)
  if (b.type === 'var' && b.name === axis) return { value: 0 }
  if (b.type === 'bin' && (b.op === '-' || b.op === '+') && b.l.type === 'var' && b.l.name === axis) {
    const l = leafOf(b.r, scope)
    if (!l || (l.name && b.op === '+')) return null
    return b.op === '-' ? l : { value: -l.value }
  }
  return null
}

const setLeaf = (l: Leaf, v: number, vars: Record<string, number>): Leaf => {
  if (l.name) vars[l.name] = v
  return { ...l, value: v }
}

export function handlesFor(src: string, node: Node, scope: Scope, angle: AngleMode): Handle[] {
  // The coordinates belong to the curve, whatever the calculator has stored under those names.
  const values: Scope = Object.create(null)
  const own = node.type === 'list' ? [] : node.type === 'tuple' ? ['t', 'θ'] : ['x', 'y', 't', 'θ']
  for (const k in scope) if (!own.includes(k)) values[k] = scope[k]
  return handlesIn(src, node, values, angle)
}

function handlesIn(src: string, node: Node, scope: Scope, angle: AngleMode): Handle[] {
  const points = pointHandles(src, node, scope)
  if (points.length) return points
  if (node.type !== 'rel') return parabolaOrLine(src, '', node, scope, angle)
  if (node.op !== '=') return []
  const l = unparen(node.l)
  if (l.type === 'var' && l.name === 'y') return parabolaOrLine(src, src.slice(0, node.r.span.start), node.r, scope, angle)
  return circle(node.l, node.r, scope)
}

function pointHandles(src: string, node: Node, scope: Scope): Handle[] {
  const items = node.type === 'tuple' ? [node] : node.type === 'list' ? node.items : []
  return items.flatMap((t, i): Handle[] => {
    if (t.type !== 'tuple' || t.items.length !== 2) return []
    const [a, b] = t.items
    const [x, y] = [leafOf(a, scope), leafOf(b, scope)]
    if (!x || !y) return []
    return [{
      id: `p${i}`, x: x.value, y: y.value, role: 'point',
      drag: (px, py, round, roundX = round) => {
        const vars: Record<string, number> = {}
        const [nx, ny] = [setLeaf(x, roundX(px), vars), setLeaf(y, round(py), vars)]
        const put = (text: string, at: Span, l: Leaf) => (l.name ? text : text.slice(0, at.start) + s(l.value) + text.slice(at.end))
        // Replace the later span first so the earlier one stays valid.
        return { src: put(put(src, b.span, ny), a.span, nx), vars }
      },
    }]
  })
}

function parabolaOrLine(src: string, head: string, body: Node, scope: Scope, angle: AngleMode): Handle[] {
  // a(x − h)² + k
  const b = unparen(body)
  let sq = b
  let k: Leaf = { value: 0 }
  let turned = 1
  if (b.type === 'bin' && (b.op === '+' || b.op === '-')) {
    const leaf = leafOf(b.r, scope)
    if (leaf && !(leaf.name && b.op === '-')) { k = b.op === '-' ? { value: -leaf.value } : leaf; sq = unparen(b.l) }
    // k ± a(x − h)², the same thing the other way round.
    const first = leaf ? null : leafOf(b.l, scope)
    if (first) { k = first; sq = unparen(b.r); if (b.op === '-') turned = -1 }
  }
  let a: Leaf = { value: turned }
  if (sq.type === 'neg') { a = { value: -a.value }; sq = unparen(sq.arg) }
  if (sq.type === 'bin' && sq.op === '*') {
    const leaf = leafOf(sq.l, scope)
    if (leaf && !(leaf.name && a.value === -1)) { a = { ...leaf, value: leaf.value * a.value }; sq = unparen(sq.r) }
  }
  const h = shiftedSquare(sq, 'x', scope)
  if (h && a.value !== 0) {
    const text = (A: Leaf, H: Leaf, K: Leaf) => {
      const f = factor(A.value, A.name)
      return `${head}${f}${minusIn('x', H.value, H.name)}^2${plus(K.value, K.name)}`
    }
    return [
      {
        id: 'vertex', x: h.value, y: k.value, role: 'vertex',
        drag: (x, y, round, roundX = round) => {
          const vars: Record<string, number> = {}
          const [H, K] = [setLeaf(h, roundX(x), vars), setLeaf(k, round(y), vars)]
          return { src: text(a, H, K), vars }
        },
      },
      {
        id: 'stretch', x: h.value + 1, y: k.value + a.value, role: 'stretch',
        drag: (_x, y, round) => {
          const vars: Record<string, number> = {}
          const v = round(y - k.value)
          return v === 0 ? {} : { src: text(setLeaf(a, v, vars), h, k), vars }
        },
      },
    ]
  }

  // Lines and expanded parabolas. Read the coefficients with every variable filled in.
  const vars = Object.fromEntries([...freeVars(body)].filter((n) => n !== 'x' && scope[n] !== undefined).map((n) => [n, scope[n]]))
  let p: number[] | undefined
  try { p = polynomial(body, 'x', emptyEnv({ vars, angle }))?.map((c) => c.v) } catch { return [] }
  if (!p || !p.every(Number.isFinite)) return []
  while (p.length > 1 && p[p.length - 1] === 0) p.pop()

  if (p.length <= 2) {
    if (body.type === 'num' && !head) return []
    const [q, m = 0] = p
    const named = lineLeaves(body, scope)
    if (!named && Object.keys(vars).length) return []
    const M: Leaf = named?.m ?? { value: m }
    const B: Leaf = named?.b ?? { value: q }
    const text = (mm: Leaf, bb: Leaf) => {
      // A bare "3" is no longer an equation with handles, so a level line written without "y =" stays 0x + 3.
      const f = mm.value === 0 && !mm.name ? (head ? '' : '0x') : `${factor(mm.value, mm.name)}x`
      return head + (f ? f + plus(bb.value, bb.name) : bb.name ?? s(bb.value))
    }
    const handles: Handle[] = [{
      id: 'intercept', x: 0, y: q, role: 'intercept',
      drag: (_x, y, round) => {
        const vs = {}
        const next = setLeaf(B, round(y), vs)
        // x/2 + 1 keeps its x/2: only the number at the end changes.
        const kept = named ? null : slopeText(src, body, q, scope)
        return { src: kept === null ? text(M, next) : head + kept + plus(next.value), vars: vs }
      },
    }]
    handles.push({
      id: 'slope', x: 1, y: q + m, role: 'slope',
      drag: (x, y, round) => {
        const vs = {}
        const run = Math.abs(x) < 0.25 ? 0.25 * (Math.sign(x) || 1) : x
        return { src: text(setLeaf(M, round((y - q) / run), vs), B), vars: vs }
      },
    })
    return handles
  }
  if (p.length === 3 && !Object.keys(vars).length) {
    const [c, bb, aa] = p
    const vx = -bb / (2 * aa)
    return [{
      id: 'vertex', x: vx, y: c - (bb * bb) / (4 * aa), role: 'vertex',
      // Keep the expanded form: b = −2ah and c = k + ah².
      drag: (x, y, round, roundX = round) => {
        const [H, K] = [roundX(x), round(y)]
        const [B, C] = [-2 * aa * H, K + aa * H * H].map((v) => Number(v.toPrecision(12)))
        const bx = B === 0 ? '' : `${plus(B).replace(/(?<=[+-] )1$/, '')}x`
        return { src: `${head}${factor(aa)}x^2${bx}${plus(C)}` }
      },
    }]
  }
  return []
}

/** The text of the x part of a line whose constant, if any, is a plain number at its end. */
function slopeText(src: string, body: Node, constant: number, scope: Scope): string | null {
  if (body.type === 'paren' || !freeVars(body).has('x')) return null
  const text = (n: Node) => src.slice(n.span.start, n.span.end)
  if (body.type === 'bin' && (body.op === '+' || body.op === '-') && !freeVars(body.r).has('x')) {
    const last = leafOf(body.r, scope, body.op === '-' ? -1 : 1)
    return last && Math.abs(last.value - constant) < 1e-12 * Math.max(1, Math.abs(constant)) ? text(body.l) : null
  }
  return constant === 0 && !(body.type === 'bin' && (body.op === '+' || body.op === '-')) ? text(body) : null
}

/** mx + b where m and b are single numbers or variables. */
function lineLeaves(body: Node, scope: Scope): { m: Leaf; b: Leaf } | null {
  const u = unparen(body)
  const slope = (n: Node): Leaf | null => {
    const t = unparen(n)
    if (t.type === 'var' && t.name === 'x') return { value: 1 }
    if (t.type === 'neg') { const l = slope(t.arg); return l && !l.name ? { value: -l.value } : null }
    if (t.type === 'bin' && t.op === '*' && t.r.type === 'var' && t.r.name === 'x') return leafOf(t.l, scope)
    return null
  }
  const only = slope(u)
  if (only) return { m: only, b: { value: 0 } }
  if (u.type === 'bin' && (u.op === '+' || u.op === '-')) {
    const [m, b] = [slope(u.l), leafOf(u.r, scope)]
    if (m && b && !(b.name && u.op === '-')) return { m, b: u.op === '-' ? { value: -b.value } : b }
  }
  return null
}

/** (x − a)² + (y − b)² = R² */
function circle(lhs: Node, rhs: Node, scope: Scope): Handle[] {
  const l = unparen(lhs)
  if (l.type !== 'bin' || l.op !== '+') return []
  const [a, b] = [shiftedSquare(l.l, 'x', scope), shiftedSquare(l.r, 'y', scope)]
  if (!a || !b) return []
  const r = unparen(rhs)
  const squared = r.type === 'bin' && r.op === '^' && r.r.type === 'num' && r.r.value === 2 ? leafOf(r.l, scope) : null
  const plain = squared ? null : leafOf(r, scope)
  const R = squared ? Math.abs(squared.value) : plain && plain.value > 0 ? Math.sqrt(plain.value) : null
  if (R === null) return []
  const text = (A: Leaf, B: Leaf, right: string) => `${minusIn('x', A.value, A.name)}^2 + ${minusIn('y', B.value, B.name)}^2 = ${right}`
  const right = squared ? `${squared.name ?? s(squared.value)}^2` : (plain!.name ?? s(plain!.value))
  return [
    {
      id: 'center', x: a.value, y: b.value, role: 'center',
      drag: (x, y, round, roundX = round) => {
        const vars: Record<string, number> = {}
        return { src: text(setLeaf(a, roundX(x), vars), setLeaf(b, round(y), vars), right), vars }
      },
    },
    {
      id: 'radius', x: a.value + R, y: b.value, role: 'radius',
      drag: (x, y, round) => {
        const v = round(Math.hypot(x - a.value, y - b.value))
        if (!(v > 0)) return {}
        const vars: Record<string, number> = {}
        if (squared) { const q = setLeaf(squared, v, vars); return { src: text(a, b, `${q.name ?? s(q.value)}^2`), vars } }
        const q = setLeaf(plain!, Number((v * v).toPrecision(8)), vars)
        return { src: text(a, b, q.name ?? s(q.value)), vars }
      },
    },
  ]
}

