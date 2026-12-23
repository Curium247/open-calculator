import { bin, children, num, unparen, walk, type BinNode, type Node, type RelNode, type Span } from './ast'
import { parse } from './parser'

/** The result of a token edit: new source, and where the edited token now sits. */
export interface TokenEdit { src: string; span: Span }

const splice = (src: string, at: Span, text: string): string => src.slice(0, at.start) + text + src.slice(at.end)

// ------------------------------------------------- does the text still mean it?

/** The same tree with one node exchanged for another. */
function swap(n: Node, target: Node, by: Node): Node {
  if (n === target) return by
  const s = (c: Node) => swap(c, target, by)
  switch (n.type) {
    case 'bin': case 'rel': return { ...n, l: s(n.l), r: s(n.r) } as Node
    case 'neg': case 'pos': case 'fact': case 'percent': case 'degree': case 'paren': case 'abs': return { ...n, arg: s(n.arg) }
    case 'call': return { ...n, args: n.args.map(s), sub: n.sub && s(n.sub) }
    case 'chain': return { ...n, parts: n.parts.map(s) as RelNode[] }
    case 'tuple': case 'list': return { ...n, items: n.items.map(s) }
    case 'matrix': return { ...n, rows: n.rows.map((r) => r.map(s)) }
    default: return n
  }
}

/**
 * What an expression computes, as a string: brackets, the order of terms and factors, and where
 * a minus sign sits in a product do not matter. Two texts with equal shapes have the same grouping.
 */
function shape(n: Node): string {
  const terms: string[] = []
  const collect = (m: Node, sign: 1 | -1): void => {
    const u = unparen(m)
    if (u.type === 'pos') return collect(u.arg, sign)
    if (u.type === 'neg') return collect(u.arg, sign === 1 ? -1 : 1)
    if (u.type === 'bin' && (u.op === '+' || u.op === '-') && u.r.type !== 'percent') {
      collect(u.l, sign)
      return collect(u.r, u.op === '+' ? sign : sign === 1 ? -1 : 1)
    }
    const p = product(u)
    terms.push((p.sign * sign < 0 ? '-' : '+') + p.key)
  }
  collect(n, 1)
  return terms.sort().join('')
}
function product(n: Node): { sign: number; key: string } {
  const [up, down]: string[][] = [[], []]
  let sign = 1
  const collect = (m: Node, top: boolean): void => {
    const u = unparen(m)
    if (u.type === 'pos') return collect(u.arg, top)
    if (u.type === 'neg') { sign = -sign; return collect(u.arg, top) }
    if (u.type === 'bin' && (u.op === '*' || u.op === '/')) { collect(u.l, top); return collect(u.r, u.op === '*' ? top : !top) }
    if (u.type === 'num' && u.value < 0) sign = -sign
    ;(top ? up : down).push(atom(u))
  }
  collect(n, true)
  return { sign, key: `${up.sort().join('*')}${down.length ? `/${down.sort().join('/')}` : ''}` }
}
function atom(n: Node): string {
  switch (n.type) {
    case 'num': return String(Math.abs(n.value))
    case 'var': return n.name
    case 'slot': return `{${n.name}}`
    case 'hole': return '□'
    case 'bin': return n.op === '+' || n.op === '-' ? (n.r.type === 'percent' ? `(${shape(n.l)} ${n.op}of ${shape(n.r)})` : `(${shape(n)})`) : `(${shape(n.l)} ${n.op} ${shape(n.r)})`
    case 'call': {
      const args = n.sub ? [...n.args, n.sub] : n.args
      return `${n.fn}[${args.map(shape).join(',')}]`
    }
    case 'rel': return `(${shape(n.l)} ${n.op} ${shape(n.r)})`
    case 'matrix': return `[${n.rows.map((r) => r.map(shape).join(',')).join(';')}]`
    default: return `${n.type}[${children(n).map(shape).join(',')}]`
  }
}

/** Longer names count as one word only where the edited expression already uses them so. */
const names = (...roots: Node[]): Set<string> => {
  const out = new Set<string>()
  roots.forEach((r) => walk(r, (n) => { if (n.type === 'var' && n.name.length > 1) out.add(n.name) }))
  return out
}

/** The first candidate that reads as `want`; when none does, the first one as it stands. */
function pick<T extends { src: string }>(want: Node, candidates: T[]): T {
  const known = names(want)
  const goal = shape(want)
  return candidates.find((c) => { const p = parse(c.src, known); return p.node !== null && shape(p.node) === goal }) ?? candidates[0]
}

/**
 * The same edits with the arguments around them bracketed: in "sin x^2" an x replaced by (y + 1)
 * would otherwise become the sine's whole argument, and the power would move outside.
 */
function bracketed<T extends TokenEdit>(src: string, root: Node, at: Span, edits: T[]): T[] {
  const loose: Span[] = []
  walk(root, (n) => {
    const arg = n.type === 'call' && !n.parens ? n.args[0] : null
    if (arg && arg.span.start <= at.start && arg.span.end >= at.end) loose.unshift(arg.span)
  })
  return loose.flatMap((arg) => edits.map((e) => {
    const end = e.src.length - (src.length - arg.end)
    return { ...e, src: `${e.src.slice(0, arg.start)}(${e.src.slice(arg.start, end)})${e.src.slice(end)}`, span: { start: e.span.start + 1, end: e.span.end + 1 } }
  }))
}

/** Step that matches how precisely a number was written: 3 → 1, 0.25 → 0.01. */
export const stepFor = (raw: string): number => {
  const d = /\.(\d*)/.exec(raw)
  return d ? 10 ** -Math.max(1, Math.min(6, d[1].length)) : 1
}

const text = (v: number, step: number): string => {
  const places = Math.max(0, Math.ceil(-Math.log10(step) - 1e-9))
  if (places) return Math.abs(v).toFixed(Math.min(15, places))
  // A lower-case "1e+21" would read as 1·e + 21.
  return String(Math.abs(Number.isInteger(v) ? v : Math.round(v * 1e9) / 1e9)).replace('e', 'E')
}

/** The number's value including a sign written directly in front of it, as in "x − 3" or "−3". */
export function signedValue(src: string, span: Span): number {
  const raw = Number(src.slice(span.start, span.end))
  return signAt(src, span) === '-' ? -raw : raw
}

const bindsTighter = (src: string, end: number): boolean => /^\s*[\^!]/.test(src.slice(end))

/** A + or − we may flip to change the number's sign without changing anything else. */
function signAt(src: string, span: Span): '+' | '-' | null {
  if (bindsTighter(src, span.end)) return null
  const before = src.slice(0, span.start).trimEnd()
  const c = before.at(-1)
  return c === '+' || c === '-' ? c : null
}

/**
 * Writes a new signed value over a number token. Crossing zero flips the sign in front
 * ("x − 3" becomes "x + 1", never "x − -1") and brackets are used only when unavoidable.
 */
export function setNumber(src: string, span: Span, value: number, step = 1): TokenEdit {
  const easy = writeNumber(src, span, value, step)
  const root = parse(src).node
  const old = root && nodeAt(root, 'num', span.start)
  if (!old || old.span.end !== span.end) return easy
  // With a minus in front, "x − 3" shows as −3, so the token itself holds the opposite sign.
  const own = signAt(src, span) === '-' ? -value : value
  const mag = text(value, step)
  const inBrackets: TokenEdit = own < 0 && Number(mag) !== 0
    ? { src: splice(src, span, `(-${mag})`), span: { start: span.start + 2, end: span.start + 2 + mag.length } }
    : { src: splice(src, span, mag), span: { start: span.start, end: span.start + mag.length } }
  return pick(swap(root, old, num(Math.sign(own) * Number(mag))), [easy, inBrackets, ...bracketed(src, root, span, [easy, inBrackets])])
}

function writeNumber(src: string, span: Span, value: number, step: number): TokenEdit {
  const mag = text(value, step)
  const negative = value < 0 && Number(mag) !== 0
  const at = (s: string, start: number): TokenEdit => ({ src: s, span: { start, end: start + mag.length } })
  const sign = signAt(src, span)
  const put = splice(src, span, mag)

  if (sign) {
    const pos = src.slice(0, span.start).trimEnd().length - 1
    const before = src.slice(0, pos).trimEnd().at(-1)
    const unary = before === undefined || '(,=<>*/^|[;{+-≤≥'.includes(before)
    if (negative === (sign === '-')) return at(put, span.start)
    if (unary) {
      // Drop a leading minus, or turn a leading plus into one.
      return sign === '-' ? at(splice(put, { start: pos, end: span.start }, ''), pos) : at(splice(put, { start: pos, end: pos + 1 }, '-'), span.start)
    }
    return at(splice(put, { start: pos, end: pos + 1 }, negative ? '-' : '+'), span.start)
  }
  if (!negative) return at(put, span.start)
  const before = src.slice(0, span.start).trimEnd().at(-1)
  const open = before === undefined || '(,=<>|[;≤≥'.includes(before)
  if (open && !bindsTighter(src, span.end)) return at(splice(src, span, `-${mag}`), span.start + 1)
  return at(splice(src, span, `(-${mag})`), span.start + 2)
}

/** Replaces a token with typed text, bracketing it when it would otherwise change the maths around it. */
export function setText(src: string, span: Span, raw: string): TokenEdit {
  const t = raw.trim()
  const easy = writeText(src, span, t)
  const root = parse(src).node
  let old: Node | null = null
  if (root) walk(root, (n) => { if (['num', 'var', 'slot', 'hole'].includes(n.type) && n.span.start === span.start && n.span.end === span.end) old = n })
  const by = parse(t, root ? names(root) : undefined).node
  if (!root || !old || !by) return easy
  const others = [t, `(${t})`].flatMap((body) => ['', ' ', '*', '_'].flatMap((l) => ['', ' ', '*'].map((r): TokenEdit => (
    { src: splice(src, span, l + body + r), span: { start: span.start + l.length, end: span.start + l.length + body.length } }
  ))))
  const edits = [easy, ...others]
  return pick(swap(root, old, by), [...edits, ...bracketed(src, root, span, edits)])
}

function writeText(src: string, span: Span, t: string): TokenEdit {
  const atom = /^(?:\d+\.?\d*|\.\d+|[A-Za-z\u0391-\u03c9](?:_?\w+)?|[A-Za-z]+\([^()]*\)|\([^()]*\))$/.test(t)
  const alone = !src.slice(0, span.start).trim() && !src.slice(span.end).trim()
  let body = atom || alone ? t : `(${t})`
  // "2x" with 2 → a must not become the single name "ax".
  const [l, r] = [src[span.start - 1] ?? '', src[span.end] ?? '']
  const word = /[A-Za-z0-9_.\u0391-\u03c9]/
  let start = span.start
  if (word.test(l) && word.test(body[0] ?? '')) { body = `*${body}`; start++ }
  // "1x" and "5(" read fine as they are; "2e3" would turn into scientific notation.
  const coefficient = /^[\d.]+$/.test(body) && /[A-Za-z_\u0391-\u03c9]/.test(r) && !/[eE]/.test(r)
  if (!coefficient && word.test(r) && word.test(body.at(-1) ?? '')) body += '*'
  else if (r === '(' && /[A-Za-z\u0391-\u03c9]$/.test(body)) body += '*'
  const len = body.replace(/^\*|\*$/g, '').length
  return { src: splice(src, span, body), span: { start, end: start + len } }
}

/** Fills every blank with the same name at once. */
export function fillSlots(src: string, root: Node, name: string, span: Span, raw: string): string {
  const spans: Span[] = []
  walk(root, (n) => { if (n.type === 'slot' && (name ? n.name === name : n.span.start === span.start)) spans.push(n.span) })
  const t = raw.trim()
  return spans.sort((a, b) => b.start - a.start).reduce((s, at) => {
    const before = s.slice(0, at.start).trimEnd().at(-1)
    const free = before === undefined || '(,=<>'.includes(before)
    const full = setText(s, at, raw)
    const p = parse(s).node
    const slot = p && nodeAt(p, 'slot', at.start)
    const by = parse(t).node
    // "-3x" reads better than "(-3)x", where it means the same.
    return t.startsWith('-') && free && slot && by && !bindsTighter(s, at.end) ? pick(swap(p, slot, by), [full, { src: splice(s, at, t) }].reverse()).src : full.src
  }, src)
}

const OPS: Record<string, string> = { '+': '+', '-': '-', '*': '*', '/': '/', '^': '^' }

const level = (o: string): number => (o === '+' || o === '-' ? 1 : o === '^' ? 3 : 2)

/** The node's source with its operator replaced and its operands bracketed where the new operator needs it. */
function swapped(src: string, node: BinNode, op: string, always: boolean): string {
  // sin^2(x) carries its exponent inside the call, so the two halves are not simply left and right.
  const inside = node.l.span.end > node.opSpan.start
  const left = inside ? src.slice(node.l.span.start, node.opSpan.start) + src.slice(node.r.span.end, node.l.span.end) : src.slice(node.l.span.start, node.l.span.end)
  const right = src.slice(node.r.span.start, node.r.span.end)
  if (inside && op === '^') return src.slice(node.span.start, node.span.end)
  const wrap = (n: Node, s: string, onRight: boolean): string => {
    if (n.type === 'neg' && (onRight || op === '^')) return `(${s})`
    if (n.type !== 'bin') return always && children(n).length && n.type !== 'paren' ? `(${s})` : s
    const [inner, outer] = [level(n.op), level(op)]
    return always || inner < outer || (inner === outer && (onRight || op === '^')) ? `(${s})` : s
  }
  const gap = !inside && level(op) === 1 && /\s/.test(src.slice(node.l.span.end, node.r.span.start)) ? ' ' : ''
  return wrap(node.l, left, false) + gap + OPS[op] + gap + wrap(node.r, right, true)
}

/** Swaps one operator for another, adding brackets so that nothing else in the expression regroups. */
export function changeOperator(src: string, root: Node, node: BinNode, op: string): string {
  const at = (body: string): TokenEdit => ({ src: splice(src, node.span, body), span: node.span })
  const parent = parentOf(root, node)
  const outer = parent?.type === 'bin' ? level(parent.op) : parent?.type === 'neg' ? 2 : 0
  const isRight = parent?.type === 'bin' && parent.r === node
  const [plain, full] = [swapped(src, node, op, false), swapped(src, node, op, true)]
  const regroups = level(op) < outer || (level(op) === outer && isRight)
  const candidates = [at(plain), at(`(${plain})`), at(full), at(`(${full})`), at(` (${full}) `)]
  if (regroups) candidates.shift()
  return pick(swap(root, node, bin(op as BinNode['op'], node.l, node.r)), [...candidates, ...bracketed(src, root, node.span, candidates)]).src
}

export function parentOf(root: Node, target: Node): Node | null {
  for (const c of children(root)) {
    if (c === target) return root
    const p = parentOf(c, target)
    if (p) return p
  }
  return null
}

export function nodeAt(root: Node, type: Node['type'], start: number): Node | null {
  let hit: Node | null = null
  walk(root, (n) => { if (n.type === type && n.span.start === start) hit = n })
  return hit
}

export function operatorAt(root: Node, start: number): BinNode | null {
  let hit: BinNode | null = null
  walk(root, (n) => { if (n.type === 'bin' && !n.implicit && n.opSpan.start === start && n.opSpan.end > n.opSpan.start) hit = n })
  return hit
}

export function relationAt(root: Node, start: number): RelNode | null {
  let hit: RelNode | null = null
  walk(root, (n) => { if (n.type === 'rel' && n.opSpan.start === start) hit = n })
  return hit
}

/**
 * Fractions and powers draw no operator symbol to click, so the token to the right of
 * the invisible operator offers the swap instead.
 */
export function hiddenOperator(root: Node, start: number): BinNode | null {
  let hit: BinNode | null = null
  walk(root, (n) => {
    if (n.type === 'bin' && !n.implicit && (n.op === '/' || n.op === '^') && n.opSpan.end > 0) {
      const r = unparen(n.r)
      if (r.span.start === start && children(r).length === 0) hit = n
    }
  })
  return hit
}
