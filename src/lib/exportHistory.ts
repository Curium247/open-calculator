import { answer, type Format } from '@/components/scientific/Outcome'
import type { LineResult } from '@/engine/calc'
import { toLatex } from '@/engine/latex'
import type { Dict } from '@/i18n'
import type { Entry } from '@/store/calculator'

/** Quoted, and defused when a cell starts like a spreadsheet formula. */
const cell = (s: string): string => `"${(/^[=+\-@\t]/.test(s) && !/^-?[\d.]+(?:E-?\d+)?$/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`

export function exportHistory(kind: 'md' | 'csv' | 'tex', rows: { entry: Entry; line: LineResult }[], f: Format, t: Dict): string {
  const data = rows.map(({ entry, line }) => {
    const a = answer(line, f, t)
    const value = line.outcome.kind === 'value' || line.outcome.kind === 'assign'
    return { src: entry.src, plain: a?.plain ?? '', latex: line.node ? toLatex(line.node) : entry.src, out: a?.latex ?? '', value, at: entry.at }
  })
  const joined = (d: (typeof data)[number]) => (d.out ? `${d.latex} ${d.value ? '=' : '\\;\\Rightarrow\\;'} ${d.out}` : d.latex)
  if (kind === 'csv') return `\ufeff${[['expression', 'result', 'latex', 'time'].join(','), ...data.map((d) => [cell(d.src), cell(d.plain), cell(d.latex), cell(new Date(d.at).toISOString())].join(','))].join('\r\n')}\r\n`
  if (kind === 'md') return `# ${t.history.title}\n\n${data.map((d) => `- $${joined(d)}$`).join('\n')}\n`
  return `\\documentclass{article}\n\\usepackage{amsmath,amssymb}\n\\begin{document}\n\\begin{gather*}\n${data.map(joined).join(' \\\\\n')}\n\\end{gather*}\n\\end{document}\n`
}
