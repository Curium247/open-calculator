import { ltr } from '@/i18n'

const HEBREW = /[\u0590-\u05ff]/
const BRACKETS: [string, string][] = [['(', ')'], ['[', ']']]

/**
 * Keeps formulas inside Hebrew sentences in one left-to-right piece. Without this the
 * browser moves their outer signs, and "|q| < 1" is shown as "q| < 1|".
 */
export function bidi(text: string): string {
  if (!HEBREW.test(text)) return text
  return text.replace(/[^\u0590-\u05ff]+/g, (run) => {
    const m = /^([\s,;:.!?"”)\]–—]*)(.*?)([\s,;:.!?"”([–—]*)$/s.exec(run)!
    let [, before, body, after] = m
    // A bracket whose partner lies in the Hebrew text belongs to the sentence, not the formula.
    for (const [open, close] of BRACKETS) {
      if (body.startsWith(open) && !body.includes(close)) { before += open; body = body.slice(1) }
      if (body.endsWith(close) && !body.includes(open)) { after = close + after; body = body.slice(0, -1) }
    }
    if (!/[\dA-Za-z\u0370-\u03ff]/.test(body)) return run
    // No-break spaces stop a line from ending in the middle of an inequality.
    return before + ltr(body.replace(/ /g, '\u00a0')) + after
  })
}
