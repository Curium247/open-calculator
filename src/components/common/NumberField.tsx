import { useState, type InputHTMLAttributes } from 'react'
import { readNumber } from '@/lib/readNumber'
import { numText } from '@/store/variables'

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> { value: number; onChange: (v: number) => void; valid?: (v: number) => boolean; /** A number `valid` refuses while it may still be half typed, once typing is over. */ onSettle?: (v: number) => void }

/** Numeric field that lets you pass through "", "-" and "1." while typing, accepts 3/4 or 2pi, and reports only real numbers. */
export function NumberField({ value, onChange, valid = () => true, onSettle, className = '', ...rest }: Props) {
  const [draft, setDraft] = useState<string | null>(null)
  const n = draft === null ? value : readNumber(draft)
  const settle = () => {
    if (draft !== null && n !== null && !valid(n)) onSettle?.(n)
    setDraft(null)
  }
  return (
    <input
      {...rest} autoComplete="off" className={`field field-math ${className}`} aria-invalid={n === null || !valid(n) || undefined}
      value={draft ?? numText(value)}
      onChange={(e) => {
        setDraft(e.target.value)
        const v = readNumber(e.target.value)
        if (v !== null && valid(v)) onChange(v)
      }}
      onBlur={settle} onKeyDown={(e) => { if (e.key === 'Enter') settle() }}
    />
  )
}
