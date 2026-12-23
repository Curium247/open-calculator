import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useBack } from '@/lib/back'
import { insets } from '@/lib/insets'

export interface MenuItem { label: string; icon?: ReactNode; onSelect: () => void; danger?: boolean; checked?: boolean; disabled?: boolean }
interface Props { label: string; trigger: ReactNode; items: (MenuItem | false | null)[]; className?: string }

/** Button with a popup list. Rendered in a portal so scroll containers cannot clip it. */
export function Menu({ label, trigger, items, className = 'btn btn-ghost btn-icon' }: Props) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const shown = items.filter((i): i is MenuItem => !!i)

  useBack(open, () => setOpen(false))
  useLayoutEffect(() => {
    const [b, l] = [button.current, list.current]
    if (!open || !b || !l) return
    const r = b.getBoundingClientRect()
    const rtl = document.documentElement.dir === 'rtl'
    const [w, h] = [l.offsetWidth, l.offsetHeight]
    l.style.left = `${Math.min(Math.max(8, rtl ? r.left : r.right - w), innerWidth - w - 8)}px`
    const safe = insets()
    l.style.top = `${r.bottom + h + 6 > innerHeight - safe.bottom ? Math.max(8 + safe.top, r.top - h - 6) : r.bottom + 6}px`
    l.querySelector<HTMLElement>('button:not(:disabled)')?.focus()
  }, [open])
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => { if (!list.current?.contains(e.target as Element) && !button.current?.contains(e.target as Element)) setOpen(false) }
    document.addEventListener('pointerdown', away, true)
    window.addEventListener('scroll', away, true)
    return () => { document.removeEventListener('pointerdown', away, true); window.removeEventListener('scroll', away, true) }
  }, [open])

  return (
    <>
      <button ref={button} type="button" className={className} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>{trigger}</button>
      {open && createPortal(
        <div
          ref={list} role="menu" aria-label={label} className="float fixed z-[70] min-w-44 p-1"
          onKeyDown={(e) => {
            const all = [...(list.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])]
            const at = all.indexOf(document.activeElement as HTMLElement)
            if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); setOpen(false); button.current?.focus() }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus() }
          }}
        >
          {shown.map((i) => (
            <button
              key={i.label} type="button" role={i.checked === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={i.checked} disabled={i.disabled}
              className={`flex min-h-10 w-full items-center gap-2.5 rounded-[calc(var(--r)-2px)] px-2.5 text-start text-sm hover:bg-accent-soft focus-visible:bg-accent-soft disabled:opacity-45 ${i.danger ? 'text-danger' : ''}`}
              onClick={() => { setOpen(false); button.current?.focus(); i.onSelect() }}
            >
              {i.checked !== undefined ? <span aria-hidden className={`grid size-4 place-items-center rounded-[4px] border ${i.checked ? 'border-accent bg-accent text-on-accent' : 'border-line-2'}`}>{i.checked && <svg viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor" strokeWidth="2"><path d="M2.5 6.5 5 9l4.5-6" /></svg>}</span> : i.icon}
              {i.label}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  )
}
