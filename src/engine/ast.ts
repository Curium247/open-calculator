/** Half-open character range [start, end) into the source string. */
export interface Span {
  start: number
  end: number
}

export type BinOp = '+' | '-' | '*' | '/' | '^' | 'mod'
export type RelOp = '=' | '<' | '>' | '<=' | '>=' | '!='

interface Base {
  span: Span
}

export interface NumNode extends Base { type: 'num'; raw: string; value: number }
export interface VarNode extends Base { type: 'var'; name: string }
/** A named blank such as {b}, or an anonymous one written {}. */
export interface SlotNode extends Base { type: 'slot'; name: string }
/** Produced by error recovery where an operand is missing. */
export interface HoleNode extends Base { type: 'hole' }
export interface BinNode extends Base {
  type: 'bin'; op: BinOp; l: Node; r: Node; opSpan: Span
  /** True when the user wrote 2x rather than 2*x. */
  implicit?: boolean
}
export interface UnaryNode extends Base { type: 'neg' | 'pos'; arg: Node; opSpan: Span }
export interface PostNode extends Base { type: 'fact' | 'percent' | 'degree'; arg: Node; opSpan: Span }
export interface ParenNode extends Base { type: 'paren'; arg: Node; closed: boolean }
export interface AbsNode extends Base { type: 'abs'; arg: Node }
export interface CallNode extends Base {
  type: 'call'; fn: string; args: Node[]; fnSpan: Span
  /** log_b(x) */
  sub?: Node
  /** True when written with explicit parentheses. */
  parens: boolean
}
export interface RelNode extends Base { type: 'rel'; op: RelOp; l: Node; r: Node; opSpan: Span; raw: string }
export interface ChainNode extends Base { type: 'chain'; parts: RelNode[] }
export interface TupleNode extends Base { type: 'tuple'; items: Node[] }
export interface ListNode extends Base { type: 'list'; items: Node[] }
export interface MatrixNode extends Base { type: 'matrix'; rows: Node[][] }

export type Node =
  | NumNode | VarNode | SlotNode | HoleNode | BinNode | UnaryNode | PostNode | ParenNode
  | AbsNode | CallNode | RelNode | ChainNode | TupleNode | ListNode | MatrixNode

export const children = (n: Node): Node[] => {
  switch (n.type) {
    case 'bin': case 'rel': return [n.l, n.r]
    case 'neg': case 'pos': case 'fact': case 'percent': case 'degree': case 'paren': case 'abs': return [n.arg]
    case 'call': return n.sub ? [n.sub, ...n.args] : n.args
    case 'chain': return n.parts
    case 'tuple': case 'list': return n.items
    case 'matrix': return n.rows.flat()
    default: return []
  }
}

export function walk(n: Node, visit: (n: Node) => void): void {
  visit(n)
  for (const c of children(n)) walk(c, visit)
}

export const unparen = (n: Node): Node => (n.type === 'paren' ? unparen(n.arg) : n)

const NOWHERE: Span = { start: 0, end: 0 }

/** Builders for synthetic nodes (symbolic calculus, solver output). */
export const num = (value: number, raw = String(value)): NumNode => ({ type: 'num', raw, value, span: NOWHERE })
export const v = (name: string): VarNode => ({ type: 'var', name, span: NOWHERE })
export const bin = (op: BinOp, l: Node, r: Node, implicit = false): BinNode =>
  ({ type: 'bin', op, l, r, implicit, span: NOWHERE, opSpan: NOWHERE })
export const neg = (arg: Node): UnaryNode => ({ type: 'neg', arg, span: NOWHERE, opSpan: NOWHERE })
export const call = (fn: string, ...args: Node[]): CallNode =>
  ({ type: 'call', fn, args, parens: true, span: NOWHERE, fnSpan: NOWHERE })
export const rel = (op: RelOp, l: Node, r: Node): RelNode =>
  ({ type: 'rel', op, l, r, raw: op, span: NOWHERE, opSpan: NOWHERE })
