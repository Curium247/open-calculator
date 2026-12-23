import type { BinOp, CallNode, Node, RelNode, RelOp, Span } from './ast'
import type { Diagnostic, ErrorCode, QuickFix, WarningCode } from './errors'
import { FUNCTIONS, TRIG } from './names'
import { tokenize, type Token } from './tokenizer'

export interface ParseResult {
  /** Always present: gaps are filled with `hole` nodes so the display can render partial input. */
  node: Node | null
  diagnostics: Diagnostic[]
  /** Source left over after a stray closing bracket. */
  tail: Span | null
}

const MAX_DEPTH = 120
/** Signs, functions and powers can also nest without brackets, as in −−−x or √√√x. */
const MAX_LINKS = 300
const MAX_TOKENS = 2000

class Parser {
  private pos = 0
  private bars = 0
  private depth = 0
  private links = 0
  readonly diagnostics: Diagnostic[] = []

  constructor(private readonly src: string, private readonly tokens: Token[]) {}

  private get tok(): Token { return this.tokens[this.pos] }
  private get prev(): Token | undefined { return this.tokens[this.pos - 1] }
  private peek(n = 1): Token { return this.tokens[Math.min(this.pos + n, this.tokens.length - 1)] }
  private next(): Token { return this.tokens[this.pos++] }
  private is(kind: Token['kind'], text?: string): boolean {
    return this.tok.kind === kind && (text === undefined || this.tok.text === text)
  }

  private report(code: ErrorCode | WarningCode, span: Span, params: Record<string, string> = {}, fixes: QuickFix[] = [], severity: Diagnostic['severity'] = 'error') {
    this.diagnostics.push({ severity, code, span: { start: span.start, end: span.end }, params, fixes })
  }

  parse(): ParseResult {
    if (this.is('eof')) return { node: null, diagnostics: this.diagnostics, tail: null }
    const items = this.commaList()
    const node: Node = items.length === 1 ? items[0] : { type: 'list', items, span: { start: items[0].span.start, end: items[items.length - 1].span.end } }
    let tail: Span | null = null
    if (!this.is('eof')) {
      const t = this.tok
      if (t.kind === 'rp' || t.kind === 'rb') {
        this.report('UNMATCHED_CLOSE', t, { token: t.text }, [
          { labelKey: 'removeClose', params: { token: t.text }, action: { type: 'replace', start: t.start, end: t.end, text: '' } },
          ...(t.kind === 'rp' ? [{ labelKey: 'addOpen' as const, action: { type: 'replace' as const, start: node.span.start, end: node.span.start, text: '(' } }] : []),
        ])
      } else {
        this.report('SYNTAX', t, { token: t.text }, [
          { labelKey: 'removeChar', params: { token: t.text }, action: { type: 'replace', start: t.start, end: t.end, text: '' } },
        ])
      }
      tail = { start: t.start, end: this.src.length }
    }
    return { node, diagnostics: this.diagnostics, tail }
  }

  private commaList(): Node[] {
    const items = [this.relation()]
    while (this.is('comma')) {
      this.next()
      items.push(this.relation())
    }
    return items
  }

  private relation(): Node {
    const l = this.tok.kind === 'rel' ? this.hole(false) : this.additive()
    if (!this.is('rel')) return l
    const parts: RelNode[] = []
    let left = l
    while (this.is('rel')) {
      const op = this.next()
      const raw = this.src.slice(op.start, op.end)
      if (raw === '==') {
        this.report('DOUBLE_EQUALS', op, {}, [{ labelKey: 'singleEquals', action: { type: 'replace', start: op.start, end: op.end, text: '=' } }], 'warning')
      }
      const missing = this.atOperandEnd()
      const r = missing ? this.hole(false) : this.additive()
      if (missing || left.type === 'hole') this.report('EQ_MISSING_SIDE', op, { op: raw }, [], 'warning')
      parts.push({ type: 'rel', op: op.text as RelOp, l: left, r, raw, opSpan: { start: op.start, end: op.end }, span: { start: left.span.start, end: r.span.end } })
      left = r
    }
    if (parts.length === 1) return parts[0]
    return { type: 'chain', parts, span: { start: parts[0].span.start, end: left.span.end } }
  }

  private atOperandEnd(): boolean {
    return ['eof', 'rp', 'rb', 'comma', 'semi', 'rel'].includes(this.tok.kind) || (this.is('bar') && this.bars > 0)
  }

  /** Placeholder for a missing operand, optionally reporting why it is missing. */
  private hole(report = true): Node {
    const at = this.prev?.end ?? this.tok.start
    if (report) {
      const p = this.prev
      if (p?.kind === 'op' && this.atOperandEnd()) {
        this.report('TRAILING_OPERATOR', p, { op: this.src.slice(p.start, p.end) }, [
          { labelKey: 'removeOp', params: { op: this.src.slice(p.start, p.end) }, action: { type: 'replace', start: p.start, end: p.end, text: '' } },
        ])
      } else {
        const t = this.is('eof') ? { start: Math.max(0, at - 1), end: at } : this.tok
        this.report('MISSING_OPERAND', p ?? t, { token: p ? this.src.slice(p.start, p.end) : this.tok.text })
      }
    }
    return { type: 'hole', span: { start: at, end: at } }
  }

  private binary(op: Token, l: Node, r: Node, implicit = false): Node {
    return {
      type: 'bin', op: op.text as BinOp, l, r, implicit,
      opSpan: implicit ? { start: l.span.end, end: r.span.start } : { start: op.start, end: op.end },
      span: { start: l.span.start, end: Math.max(r.span.end, op.end) },
    }
  }

  private additive(): Node {
    if (++this.depth > MAX_DEPTH) {
      this.report('SYNTAX', this.tok, { token: this.tok.text })
      this.pos = this.tokens.length - 1
      return this.hole(false)
    }
    let l = this.multiplicative()
    while (this.is('op', '+') || this.is('op', '-')) {
      const op = this.next()
      this.skipDoubled(op)
      l = this.binary(op, l, this.multiplicative())
    }
    this.depth--
    return l
  }

  /** Reports "2++3" or "2+*3" and drops the second operator so parsing can continue. */
  private skipDoubled(op: Token): void {
    while (this.tok.kind === 'op' && this.tok.text !== '-' && !(this.tok.text === 'mod' && this.peek().kind === 'lp')) {
      const bad = this.tok
      const both = this.src.slice(op.start, bad.end)
      this.report('DOUBLE_OPERATOR', { start: op.start, end: bad.end }, { ops: both }, [
        { labelKey: 'keepFirst', params: { op: this.src.slice(op.start, op.end) }, action: { type: 'replace', start: bad.start, end: bad.end, text: '' } },
        { labelKey: 'keepLast', params: { op: this.src.slice(bad.start, bad.end) }, action: { type: 'replace', start: op.start, end: op.end, text: '' } },
      ])
      this.next()
    }
  }

  private startsOperand(): boolean {
    return ['num', 'name', 'fn', 'lp', 'lb', 'slot'].includes(this.tok.kind) || (this.is('bar') && this.bars === 0)
  }

  private multiplicative(): Node {
    let l = this.unary()
    for (;;) {
      if (this.tok.kind === 'op' && ['*', '/', 'mod'].includes(this.tok.text)) {
        const op = this.next()
        this.skipDoubled(op)
        l = this.binary(op, l, this.unary())
      } else if (this.startsOperand()) {
        const p = this.prev
        if (p?.kind === 'num' && this.tok.kind === 'num' && !this.src.slice(p.end, this.tok.start).trim()) {
          this.report('SYNTAX', { start: p.start, end: this.tok.end }, { token: this.src.slice(p.start, this.tok.end) }, [
            { labelKey: 'insertTimes', params: { left: p.text, right: this.tok.text }, action: { type: 'replace', start: p.end, end: this.tok.start, text: '*' } },
          ])
        }
        const at = this.tok.start
        const r = this.power()
        if (l.type === 'bin' && l.op === '/' && !l.implicit && r.type !== 'num') {
          this.report('SLASH_IMPLICIT', { start: l.opSpan.start, end: r.span.end }, { left: this.src.slice(l.span.start, l.span.end), right: this.src.slice(r.span.start, r.span.end) }, [
            { labelKey: 'groupDenominator', params: { den: this.src.slice(l.r.span.start, r.span.end) }, action: { type: 'replace', start: l.r.span.start, end: r.span.end, text: `(${this.src.slice(l.r.span.start, r.span.end)})` } },
          ], 'warning')
        }
        l = this.binary({ kind: 'op', text: '*', start: at, end: at }, l, r, true)
      } else return l
    }
  }

  /** Runs one more level of nesting, or gives up on input too deep to be meant. */
  private nested(parse: () => Node): Node {
    if (this.links >= MAX_LINKS) {
      this.report('SYNTAX', this.tok, { token: this.tok.text })
      this.pos = this.tokens.length - 1
      return this.hole(false)
    }
    this.links++
    const n = parse()
    this.links--
    return n
  }

  private unary(): Node {
    if (this.is('op', '-') || this.is('op', '+')) {
      const op = this.next()
      if (op.text === '+') this.skipDoubled(op)
      const arg = this.nested(() => this.unary())
      return { type: op.text === '-' ? 'neg' : 'pos', arg, opSpan: { start: op.start, end: op.end }, span: { start: op.start, end: Math.max(op.end, arg.span.end) } }
    }
    return this.power()
  }

  private power(): Node {
    const base = this.postfix()
    if (!this.is('op', '^')) return base
    const op = this.next()
    this.skipDoubled(op)
    return this.binary(op, base, this.nested(() => this.unary()))
  }

  private postfix(): Node {
    let n = this.primary()
    while (this.is('post')) {
      const op = this.next()
      const type = op.text === '!' ? 'fact' : op.text === '%' ? 'percent' : 'degree'
      n = { type, arg: n, opSpan: { start: op.start, end: op.end }, span: { start: n.span.start, end: op.end } }
    }
    return n
  }

  private primary(): Node {
    const t = this.tok
    switch (t.kind) {
      case 'num':
        this.next()
        return { type: 'num', raw: t.text, value: Number(t.text), span: { start: t.start, end: t.end } }
      case 'name':
        this.next()
        return { type: 'var', name: t.text, span: { start: t.start, end: t.end } }
      case 'slot':
        this.next()
        return { type: 'slot', name: t.text, span: { start: t.start, end: t.end } }
      case 'fn':
        return this.callExpr()
      case 'lp': {
        this.next()
        const { items, end, closed } = this.bracketed(t)
        if (items.length > 1) return { type: 'tuple', items, span: { start: t.start, end } }
        return { type: 'paren', arg: items[0], closed, span: { start: t.start, end } }
      }
      case 'lb':
        return this.matrix()
      case 'bar': {
        if (this.bars > 0) return this.hole()
        this.next()
        this.bars++
        const arg = this.atOperandEnd() ? this.hole() : this.additive()
        this.bars--
        let end = arg.span.end
        if (this.is('bar')) end = this.next().end
        else this.report('UNMATCHED_OPEN', t, { token: '|' }, [{ labelKey: 'addClose', params: { token: '|' }, action: { type: 'replace', start: end, end, text: '|' } }])
        return { type: 'abs', arg, span: { start: t.start, end } }
      }
      case 'op':
        if (t.text === 'mod' && this.peek().kind === 'lp') return this.callExpr()
        if (t.text !== '-' && t.text !== '+') {
          // "*3" or "(/2)": an operator with nothing on its left.
          this.report('MISSING_OPERAND', t, { token: this.src.slice(t.start, t.end) }, [
            { labelKey: 'removeOp', params: { op: this.src.slice(t.start, t.end) }, action: { type: 'replace', start: t.start, end: t.end, text: '' } },
          ])
          return { type: 'hole', span: { start: t.start, end: t.start } }
        }
        return this.hole()
      default:
        return this.hole()
    }
  }

  /** Parses the inside of (...) including the closing bracket; `open` has been consumed. */
  private bracketed(open: Token): { items: Node[]; end: number; closed: boolean } {
    const bars = this.bars
    this.bars = 0
    const items = this.is('rp') ? [this.hole()] : this.commaList()
    this.bars = bars
    if (this.is('rp')) return { items, end: this.next().end, closed: true }
    const at = this.is('eof') ? this.src.trimEnd().length : this.tok.start
    this.report('UNMATCHED_OPEN', open, { token: open.text }, [
      { labelKey: 'addClose', params: { token: ')' }, action: { type: 'replace', start: at, end: at, text: ')' } },
    ])
    return { items, end: Math.max(items[items.length - 1].span.end, open.end), closed: false }
  }

  private callExpr(): Node {
    const t = this.next()
    const fnSpan = { start: t.start, end: t.end }
    let fn = t.text
    let sub: Node | undefined
    if (fn === 'log2') {
      fn = 'log'
      sub = { type: 'num', raw: '2', value: 2, span: { start: t.end - 1, end: t.end } }
      fnSpan.end = t.end - 1
    }
    if (this.is('under') && fn === 'log') {
      this.next()
      sub = this.primary()
    }
    // sin^2(x), sin^-1(x)
    let exp: { op: Token; node: Node } | null = null
    if (this.is('op', '^')) {
      const op = this.next()
      const neg = this.is('op', '-') ? this.next() : null
      const p = this.primary()
      exp = { op, node: neg ? { type: 'neg', arg: p, opSpan: { start: neg.start, end: neg.end }, span: { start: neg.start, end: p.span.end } } : p }
    }

    let args: Node[]
    let end: number
    let parens = true
    if (this.is('lp')) {
      const b = this.bracketed(this.next())
      args = b.items
      end = b.end
    } else {
      parens = false
      const arg = this.nested(() => this.looseArg(fn))
      args = [arg]
      end = arg.span.end
    }

    const node: CallNode = { type: 'call', fn, args, sub, parens, fnSpan, span: { start: t.start, end: Math.max(end, t.end) } }
    const [lo, hi] = FUNCTIONS[fn]
    if ((args.length < lo || args.length > hi) && !args.some((a) => a.type === 'hole')) {
      this.report('ARG_COUNT', fnSpan, { fn, expected: lo === hi ? String(lo) : `${lo}–${hi}`, got: String(args.length) })
    }
    if (!exp) return node
    const e = exp.node
    if (e.type === 'neg' && e.arg.type === 'num' && e.arg.value === 1 && (TRIG.has(fn) || /^(sinh|cosh|tanh)$/.test(fn))) {
      node.fn = TRIG.has(fn) ? `arc${fn}` : `ar${fn}`
      return node
    }
    return { type: 'bin', op: '^', l: node, r: e, opSpan: { start: exp.op.start, end: exp.op.end }, span: node.span }
  }

  /** Argument without brackets: "sin 2x" takes 2x, but "√2x" takes only 2. */
  private looseArg(fn: string): Node {
    if (this.atOperandEnd() || (this.tok.kind === 'op' && this.tok.text !== '-')) return this.hole()
    if (this.is('op', '-')) {
      const op = this.next()
      const arg = this.nested(() => this.looseArg(fn))
      return { type: 'neg', arg, opSpan: { start: op.start, end: op.end }, span: { start: op.start, end: arg.span.end } }
    }
    let l = this.power()
    if (fn === 'sqrt' || fn === 'cbrt') return l
    while (this.is('num') || this.is('name') || this.is('slot')) {
      const at = this.tok.start
      l = this.binary({ kind: 'op', text: '*', start: at, end: at }, l, this.power(), true)
    }
    return l
  }

  private matrix(): Node {
    const open = this.next()
    const rows: Node[][] = [[]]
    if (!this.is('rb')) {
      for (;;) {
        rows[rows.length - 1].push(this.additive())
        if (this.is('comma')) this.next()
        else if (this.is('semi')) { this.next(); rows.push([]) } else break
      }
    }
    let end = this.prev?.end ?? open.end
    if (this.is('rb')) end = this.next().end
    else this.report('UNMATCHED_OPEN', open, { token: '[' }, [{ labelKey: 'addClose', params: { token: ']' }, action: { type: 'replace', start: end, end, text: ']' } }])
    const span = { start: open.start, end }
    if (rows.some((r) => r.length !== rows[0].length || r.length === 0)) {
      this.report('MATRIX_DIM', span, { detail: rows.map((r) => r.length).join(', ') })
    }
    return { type: 'matrix', rows, span }
  }
}

export function parse(src: string, known: ReadonlySet<string> = new Set()): ParseResult {
  const { tokens, diagnostics } = tokenize(src, known)
  if (tokens.length > MAX_TOKENS) {
    const from = tokens[MAX_TOKENS]
    diagnostics.push({ severity: 'error', code: 'SYNTAX', span: { start: from.start, end: from.end }, params: { token: from.text }, fixes: [] })
    tokens.splice(MAX_TOKENS, tokens.length, { kind: 'eof', text: '', start: from.start, end: from.start })
  }
  const p = new Parser(src, tokens)
  const res = p.parse()
  return { ...res, diagnostics: [...diagnostics, ...res.diagnostics] }
}

export const hasErrors = (d: readonly Diagnostic[]): boolean => d.some((x) => x.severity === 'error')
