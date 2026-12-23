import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { useUi } from '@/store/ui'

export function Toast() {
  const toast = useUi((s) => s.toast)
  const [gone, setGone] = useState(0)
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setGone(toast.tick), 2600)
    return () => clearTimeout(id)
  }, [toast])
  const show = toast && toast.tick !== gone
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(1.25rem+var(--safe-bottom))] z-[80] flex justify-center px-4">
      <AnimatePresence>
        {show && (
          <motion.div key={toast.tick} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} transition={{ duration: 0.18 }} className="rounded-ctl bg-ink px-4 py-2.5 text-sm font-medium text-bg shadow-float">
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
