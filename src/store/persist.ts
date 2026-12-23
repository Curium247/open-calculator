import { createJSONStorage } from 'zustand/middleware'

const pending = new Map<string, string>()
let timer: ReturnType<typeof setTimeout> | null = null

function flush() {
  if (timer) clearTimeout(timer)
  timer = null
  for (const [k, v] of pending) {
    try { localStorage.setItem(k, v) } catch { /* storage full or blocked: keep working in memory */ }
  }
  pending.clear()
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush() })
}

/** localStorage with batched writes, so a slider animating at 60 fps does not hit the disk 60 times a second. */
export const storage = createJSONStorage(() => ({
  getItem: (k) => pending.get(k) ?? (typeof localStorage === 'undefined' ? null : localStorage.getItem(k)),
  setItem: (k, v) => {
    pending.set(k, v)
    timer ??= setTimeout(flush, 400)
  },
  removeItem: (k) => { pending.delete(k); if (typeof localStorage !== 'undefined') localStorage.removeItem(k) },
}))

export const uid = (): string => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4)
