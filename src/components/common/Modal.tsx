import { useEffect, useRef, type ReactNode } from 'react'
import { useBack } from '@/lib/back'

/** Centred modal on the native <dialog>, which brings focus trapping and inertness with it. */
export function Modal({ label, onClose, children, className = '' }: { label: string; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useBack(true, onClose)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    return () => d?.close()
  }, [])
  return (
    <dialog
      ref={ref} aria-label={label} onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose() }}
      onClick={(e) => { if (e.target === ref.current) onClose() }}
      className={`float m-auto max-h-[86dvh] w-[calc(100vw-1.5rem)] overflow-hidden p-0 text-ink backdrop:bg-black/40 ${className}`}
    >
      {children}
    </dialog>
  )
}
