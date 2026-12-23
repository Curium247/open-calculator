import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useBack } from '@/lib/back'

/** Centred modal on the native <dialog>, which brings focus trapping and inertness with it. */
export function Modal({ label, onClose, children, className = '' }: { label: string; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [opener] = useState(() => document.activeElement as HTMLElement | null)
  useBack(true, onClose)
  useEffect(() => {
    const d = ref.current
    // The close event arrives late: when React runs this effect twice in development, the dialog is open again by then.
    if (d && !d.open) d.showModal()
    return () => {
      d?.close()
      // By now the dialog may be gone from the page, and the browser then forgets to give the focus back.
      if (!document.activeElement || document.activeElement === document.body || d?.contains(document.activeElement)) opener?.focus?.({ preventScroll: true })
    }
  }, [opener])
  return (
    <dialog
      ref={ref} aria-label={label} onClose={() => { if (!ref.current?.open) onClose() }} onCancel={(e) => { e.preventDefault(); onClose() }}
      onClick={(e) => { if (e.target === ref.current) onClose() }}
      className={`float m-auto max-h-[min(86dvh,calc(100dvh-1rem-2*max(var(--safe-top),var(--safe-bottom))))] w-[calc(100vw-1.5rem)] overflow-hidden p-0 text-ink backdrop:bg-black/40 ${className}`}
    >
      {children}
    </dialog>
  )
}
