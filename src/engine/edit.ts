import { children, unparen, walk, type BinNode, type Node, type RelNode, type Span } from './ast'

/** The result of a token edit: new source, and where the edited token now sits. */
export interface TokenEdit { src: string; span: Span }

const splice = (src: string, at: Span, text: string): string => src.slice(0, at.start) + text + src.slice(at.end)

/** Step that matches how precisely a number was written: 3 → 1, 0.25 → 0.01. */
export const stepFor = (raw: string): number => {
  const d = /\.(\d*)/.exec(raw)
  return d ? 10 ** -Math.max(1, Math.min(6, d[1].length)) : 1
}

const text = (v: number, step: number): string => {
  const places = Math.max(0, Math.ceil(-Math.log10(step) - 1e-9))
  const s = Math.abs(v).toFixed(Math.min(10, places))
  return places ? s : String(Math.abs(Math.round(v * 1e9) / 1e9))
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
  return spans.sort((a, b) => b.start - a.start).reduce((s, at) => {
    const neg = /^-/.test(raw.trim())
    const before = s.slice(0, at.start).trimEnd().at(-1)
    const free = before === undefined || '(,=<>'.includes(before)
    return neg && free && !bindsTighter(s, at.end) ? splice(s, at, raw.trim()) : setText(s, at, raw).src
  }, src)
}

const OPS: Record<string, string> = { '+': '+', '-': '-', '*': '*', '/': '/', '^': '^' }

/** Swaps one operator for another, adding brackets so that nothing else in the expression regroups. */
export function swapOperator(src: string, node: BinNode, op: string): string {
  const level = (o: string) => (o === '+' || o === '-' ? 1 : o === '^' ? 3 : 2)
  const wrap = (n: Node, right: boolean): string => {
    const s = src.slice(n.span.start, n.span.end)
    if (n.type === 'neg' && (right || op === '^')) return `(${s})`
    if (n.type !== 'bin') return s
    const [inner, outer] = [level(n.op), level(op)]
    return inner < outer || (inner === outer && (right || op === '^')) ? `(${s})` : s
  }
  const gap = level(op) === 1 ? ' ' : ''
  const spaced = /\s/.test(src.slice(node.l.span.end, node.r.span.start)) ? gap : ''
  return src.slice(0, node.l.span.start) + wrap(node.l, false) + spaced + OPS[op] + spaced + wrap(node.r, true) + src.slice(node.r.span.end)
}

/** Dropping to a weaker operator can change how the parent groups, so re-bracket the whole piece if needed. */
export function changeOperator(src: string, root: Node, node: BinNode, op: string): string {
  const level = (o: string) => (o === '+' || o === '-' ? 1 : o === '^' ? 3 : 2)
  const parent = parentOf(root, node)
  const out = swapOperator(src, node, op)
  if (parent?.type !== 'bin' && parent?.type !== 'neg') return out
  const outer = parent.type === 'bin' ? level(parent.op) : 2
  const isRight = parent.type === 'bin' && parent.r === node
  if (level(op) > outer || (level(op) === outer && !isRight)) return out
  const end = node.span.end + (out.length - src.length)
  return `${out.slice(0, node.span.start)}(${out.slice(node.span.start, end)})${out.slice(end)}`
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
