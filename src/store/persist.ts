import { CLEAN, isObj, type Obj } from './clean'

export { uid } from './clean'

const pending = new Map<string, string>()
let timer: ReturnType<typeof setTimeout> | null = null
let full = false
let whenFull = () => {}
let copying = false

function flush() {
  if (timer) clearTimeout(timer)
  timer = null
  let failed = false
  for (const [k, v] of pending) {
    // Storage full or blocked: keep working in memory, but say that this will not be here next time.
    try { localStorage.setItem(k, v) } catch { failed = true }
  }
  pending.clear()
  if (failed && !full) whenFull()
  full = failed
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush() })
}

/** Runs once each time saving starts to fail. */
export const onStorageFull = (run: () => void): void => { whenFull = run }

function read(key: string, text: string | null): { state: Obj; version: number } | null {
  try {
    const saved: unknown = JSON.parse(text ?? 'null')
    return isObj(saved) && isObj(saved.state) ? { state: CLEAN[key]?.(saved.state) ?? saved.state, version: 1 } : null
  } catch { return null }
}

/** localStorage with batched writes, so a slider animating at 60 fps does not hit the disk 60 times a second. */
export const storage = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each store asks for its own shape, which its cleaner produces
  getItem: (k: string): any => {
    try { return read(k, pending.get(k) ?? localStorage.getItem(k)) } catch { return null }
  },
  setItem: (k: string, value: unknown) => {
    if (copying) return
    pending.set(k, JSON.stringify(value))
    timer ??= setTimeout(flush, 400)
  },
  removeItem: (k: string) => { pending.delete(k); try { localStorage.removeItem(k) } catch { /* blocked */ } },
}

/**
 * Follows changes made in another tab. Without this, each tab would keep its own copy
 * and the last one to save would silently undo what the other did.
 */
export function followTabs(apply: Record<string, (state: Obj) => void>): void {
  window.addEventListener('storage', (e) => {
    const next = e.key && apply[e.key] ? read(e.key, e.newValue) : null
    if (!next) return
    pending.delete(e.key!)
    // The other tab has saved this already; saving it again would send it back and forth forever.
    copying = true
    try { apply[e.key!](next.state) } finally { copying = false }
  })
}
