import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { useLang, useT } from '@/i18n'
import { useBack } from '@/lib/back'

interface Props { open: boolean; title: string; onClose: () => void; children: ReactNode; header?: ReactNode; wide?: boolean }

/** Side panel on the trailing edge. The calculator stays usable beside it; on a phone it takes the screen. */
export function Drawer({ open, title, onClose, children, header, wide }: Props) {
  const t = useT()
  const rtl = useLang() === 'he'
  const ref = useRef<HTMLElement>(null)
  useBack(open, onClose)
  useEffect(() => {
    if (!open) return
    const back = document.activeElement as HTMLElement | null
    const el = ref.current
    el?.focus()
    return () => { if (!document.activeElement || document.activeElement === document.body || el?.contains(document.activeElement)) back?.focus?.() }
  }, [open])
  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          ref={ref} role="dialog" aria-label={title} tabIndex={-1}
          className={`float fixed inset-y-0 end-0 z-40 flex w-full flex-col !rounded-none pt-[var(--safe-top)] pr-[var(--safe-right)] pl-[var(--safe-left)] outline-none sm:top-[calc(0.5rem+var(--safe-top))] sm:bottom-[calc(0.5rem+var(--safe-bottom))] sm:end-[calc(0.5rem+var(--safe-end))] sm:p-0 sm:!rounded-card ${wide ? 'sm:w-[30rem]' : 'sm:w-[25rem]'}`}
          initial={{ x: rtl ? '-105%' : '105%' }} animate={{ x: 0 }} exit={{ x: rtl ? '-105%' : '105%', transition: { duration: 0.18, ease: 'easeIn' } }}
          transition={{ duration: 0.26, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <header className="flex items-center justify-between gap-2 border-b border-line py-2 ps-4 pe-2">
            <h2 className="text-base font-semibold">{title}</h2>
            <button type="button" className="btn btn-ghost btn-icon" aria-label={t.common.close} onClick={onClose}><X size={18} /></button>
          </header>
          {header}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 max-sm:pb-[calc(1rem+var(--safe-bottom))]">{children}</div>
        </motion.aside>
      )}
    </AnimatePresence>
  )
}
