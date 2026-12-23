import type { Span } from './ast'
import type { Diagnostic } from './errors'
import { FN_ALIASES, FUNCTIONS, GREEK, resolveFn } from './names'

export type TokKind =
  | 'num' | 'name' | 'fn' | 'op' | 'rel' | 'lp' | 'rp' | 'lb' | 'rb' | 'comma' | 'semi' | 'bar'
  | 'slot' | 'post' | 'under' | 'eof'

export interface Token extends Span {
  kind: TokKind
  /** Canonical text: greek names become letters, function aliases are resolved. */
  text: string
}

/** Greek names become letters. Own keys only: "constructor" is a word people can type too. */
const spelled = (name: string): string => (Object.hasOwn(GREEK, name) ? GREEK[name] : name)

const SUPERS: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', 'ⁿ': 'n',
}

/** Rewrites typographic characters into the plain syntax before anything stores a span into the string. */
export function normalizeInput(s: string): string {
  return s
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻ⁿ]+/g, (m) => {
      const t = [...m].map((c) => SUPERS[c]).join('')
      return t.length > 1 ? `^(${t})` : `^${t}`
    })
    .replace(/[×·⋅∙]/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/\u00a0/g, ' ')
    .replace(/\*\*/g, '^')
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
}

/** Function and symbol names that may be glued to neighbouring letters, as in "xsinx" or "2pir". */
const GLUED = [
  ...Object.keys(FUNCTIONS), ...Object.keys(FN_ALIASES), 'pi', 'theta',
].filter((n) => /^[A-Za-z]{2,}$/.test(n) && (n === 'pi' || n === 'ln' || n === 'theta'
  || /^(arc?)?(sin|cos|tan|sec|csc|cot)h?$/.test(n) || ['log', 'exp', 'sqrt', 'cbrt'].includes(n)))
  .sort((a, b) => b.length - a.length)

function splitLetters(run: string, known: ReadonlySet<string>): string[] {
  if (run.length === 1 || known.has(run) || resolveFn(run) || Object.hasOwn(GREEK, run) || run === 'mod') return [run]
  const out: string[] = []
  let singles = 0
  let glued = false
  for (let i = 0; i < run.length;) {
    const rest = run.slice(i)
    const hit = GLUED.find((g) => rest.startsWith(g)) ?? [...known].filter((k) => k.length > 1 && rest.startsWith(k)).sort((a, b) => b.length - a.length)[0]
    if (hit) {
      out.push(hit)
      glued = true
      i += hit.length
    } else {
      out.push(rest[0])
      singles++
      i++
    }
  }
  // "sinx" and "abc" are products; "speed" is one unknown name the student probably meant to define.
  if (glued ? singles <= 2 : run.length <= 3) return out
  return [run]
}

const ANS = new Set(['Ans', 'ans', 'ANS'])

export function tokenize(src: string, known: ReadonlySet<string> = new Set()): { tokens: Token[]; diagnostics: Diagnostic[] } {
  const tokens: Token[] = []
  const diagnostics: Diagnostic[] = []
  let i = 0
  const push = (kind: TokKind, text: string, end: number) => {
    tokens.push({ kind, text, start: i, end })
    i = end
  }
  const pushName = (raw: string, end: number) => {
    const canonical = known.has(raw) ? raw : spelled(raw)
    if (canonical === 'mod' && !known.has(raw)) push('op', 'mod', end)
    else {
      const fn = known.has(raw) ? null : resolveFn(raw)
      if (fn) push('fn', fn, end)
      else push('name', canonical, end)
    }
  }

  while (i < src.length) {
    const c = src[i]
    const rest = src.slice(i)
    if (/\s/.test(c)) { i++; continue }

    // 1E5, 1.5E-3 and 1e5 are scientific notation; "2e-3" stays "2·e − 3".
    const m = /^(?:\d+\.?\d*|\.\d+)(?:E[+-]?\d+|e\d+)?/.exec(rest)
    if (m) {
      // A number pasted from a spreadsheet or a program looks just like that, so it gets a word of warning.
      const sci = /^(\d+\.?\d*|\.\d+)e([+\-−])(\d+)(?![\p{L}\d_.])/u.exec(rest)
      if (sci && !/[\p{L}\d_.]$/u.test(src.slice(0, i))) {
        const [raw, digits, sign, power] = sci
        const text = `${digits}E${sign === '+' ? '' : '-'}${power}`
        diagnostics.push({
          severity: 'warning', code: 'E_LOOKS_SCI', span: { start: i, end: i + raw.length }, params: { read: `${digits}·e ${sign} ${power}`, text },
          fixes: [{ labelKey: 'sciNotation', params: { text }, action: { type: 'replace', start: i, end: i + raw.length, text } }],
        })
      }
      push('num', m[0], i + m[0].length)
      continue
    }

    const word = /^([A-Za-z]+)(_[A-Za-z0-9]+)?(\d*)/.exec(rest)
    if (word) {
      const [, letters, sub, digits] = word
      const full = letters + (sub ?? '') + digits
      if (ANS.has(full)) { push('name', 'Ans', i + full.length); continue }
      if (known.has(full)) { push('name', full, i + full.length); continue }
      if (sub && !resolveFn(letters)) {
        push('name', spelled(letters) + sub + digits, i + full.length)
        continue
      }
      if (digits && resolveFn(letters + digits)) { pushName(letters + digits, i + letters.length + digits.length); continue }
      const parts = splitLetters(letters, known)
      parts.forEach((p, k) => {
        const last = k === parts.length - 1
        const takesDigits = last && digits && !sub && !resolveFn(p) && !Object.hasOwn(GREEK, p) && p !== 'e'
        pushName(p + (takesDigits ? digits : ''), i + p.length + (takesDigits ? digits.length : 0))
      })
      continue
    }

    const greek = /^([\u0391-\u03a9\u03b1-\u03c9])(_[A-Za-z0-9]+)?/.exec(rest)
    if (greek) { push('name', greek[0], i + greek[0].length); continue }
    if (c === '∞') { push('name', '∞', i + 1); continue }
    if ('√∛∑∏∫'.includes(c)) { pushName(c, i + 1); continue }

    if (c === '{') {
      const s = /^\{\s*([A-Za-z\u0391-\u03c9]?[A-Za-z0-9_\u0391-\u03c9]*)\s*\}/.exec(rest)
      if (s) { push('slot', spelled(s[1]), i + s[0].length); continue }
    }

    const two = src.slice(i, i + 2)
    if (['<=', '>=', '!=', '=='].includes(two) && !(two === '!=' && src[i + 2] === '=')) {
      push('rel', two === '==' ? '=' : two, i + 2)
      continue
    }
    const single: Record<string, [TokKind, string]> = {
      '+': ['op', '+'], '-': ['op', '-'], '*': ['op', '*'], '/': ['op', '/'], '^': ['op', '^'],
      '×': ['op', '*'], '÷': ['op', '/'], '−': ['op', '-'],
      '=': ['rel', '='], '<': ['rel', '<'], '>': ['rel', '>'], '≤': ['rel', '<='], '≥': ['rel', '>='], '≠': ['rel', '!='],
      '(': ['lp', '('], ')': ['rp', ')'], '[': ['lb', '['], ']': ['rb', ']'], ',': ['comma', ','], ';': ['semi', ';'],
      '|': ['bar', '|'], '!': ['post', '!'], '%': ['post', '%'], '°': ['post', '°'], _: ['under', '_'],
    }
    const hit = single[c]
    if (hit) { push(hit[0], hit[1], i + 1); continue }

    const len = String.fromCodePoint(src.codePointAt(i) ?? 0).length
    diagnostics.push({
      severity: 'error', code: 'SYNTAX', span: { start: i, end: i + len }, params: { token: src.slice(i, i + len) },
      fixes: [{ labelKey: 'removeChar', params: { token: src.slice(i, i + len) }, action: { type: 'replace', start: i, end: i + len, text: '' } }],
    })
    i += len
  }
  tokens.push({ kind: 'eof', text: '', start: src.length, end: src.length })
  return { tokens, diagnostics }
}
