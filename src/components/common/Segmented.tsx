import { motion } from 'framer-motion'
import { useId, type ReactNode } from 'react'

interface Props<T extends string> {
  label: string
  value: T
  options: { value: T; label: ReactNode; title?: string }[]
  onChange: (v: T) => void
  size?: 'sm' | 'md'
  className?: string
  /** Fill the row, sharing the width equally. */
  wide?: boolean
  mono?: boolean
}

/** Radio group drawn as one control, with a thumb that slides to the choice. */
export function Segmented<T extends string>({ label, value, options, onChange, size = 'md', className = '', wide, mono }: Props<T>) {
  const id = useId()
  const move = (dir: number) => {
    const at = options.findIndex((o) => o.value === value)
    const next = options[(at + dir + options.length) % options.length]
    onChange(next.value)
    requestAnimationFrame(() => document.getElementById(`${id}-${next.value}`)?.focus())
  }
  return (
    <div
      role="radiogroup" aria-label={label}
      className={`${wide ? 'flex' : 'inline-flex'} rounded-ctl border border-line bg-sunken p-0.5 ${className}`}
      onKeyDown={(e) => {
        const rtl = document.documentElement.dir === 'rtl' ? -1 : 1
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); move(e.key === 'ArrowRight' ? rtl : 1) }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); move(e.key === 'ArrowLeft' ? -rtl : -1) }
      }}
    >
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value} id={`${id}-${o.value}`} type="button" role="radio" aria-checked={on} title={o.title} tabIndex={on ? 0 : -1} onClick={() => onChange(o.value)}
            className={`relative flex items-center justify-center rounded-[calc(var(--r)-3px)] whitespace-nowrap transition-colors ${wide ? 'min-w-0 flex-1' : ''} ${size === 'sm' ? 'min-h-7 px-2 text-xs' : 'min-h-9 px-3.5 text-sm'} ${mono ? 'font-mono' : 'font-medium'} ${on ? 'text-accent' : 'text-ink-2 hover:text-ink'}`}
          >
            {on && <motion.span layoutId={id} className="absolute inset-0 rounded-[inherit] border border-line bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)]" transition={{ type: 'spring', stiffness: 520, damping: 42 }} />}
            <span className="relative flex items-center gap-1.5">{o.label}</span>
          </button>
        )
      })}
    </div>
  )
}
