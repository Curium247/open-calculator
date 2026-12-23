import { CLEAN, isObj, uid, type Obj } from './clean'
import { gather, merge, same, scatter, type Doc, type Saved, type SavedAll } from './merge'

export { uid } from './clean'

/** Workspaces go first: they say which one the calculator, variables and graph belong to. */
const KEYS = ['oc-workspaces', 'oc-settings', 'oc-calculator', 'oc-variables', 'oc-graph', 'oc-formulas']
const INSIDE = ['oc-calculator', 'oc-variables', 'oc-graph']
const RETELL = 10_000

/** This tab's changes that are not in storage yet. */
const pending = new Map<string, string>()
/** What storage held when this tab last looked. */
const seen = new Map<string, string | null>()
/** The last few saves of each key that this tab knows, newest first. */
const history = new Map<string, { rev: string; text: string }[]>()
const REVS = 30
/** The names of the save in `seen` and those before it. */
const parents = new Map<string, string[]>()
/** Each tab has its own mode and half-typed line; these are its values at the last save. */
const own: { mode?: unknown; input?: unknown } = {}
let workspace: string | null = null
let timer: ReturnType<typeof setTimeout> | null = null
let told = -Infinity
let whenFull = () => {}
/** What each store starts with when nothing is saved yet. */
let fresh: SavedAll = {}
let apply: ((d: Doc, switched: boolean) => void) | null = null
let copying = false

function parse(key: string, text: string | null | undefined): Saved | null {
  try {
    const saved: unknown = JSON.parse(text ?? 'null')
    if (!isObj(saved) || !isObj(saved.state)) return null
    return { state: CLEAN[key]?.(saved.state) ?? saved.state, ...(typeof saved.of === 'string' ? { of: saved.of } : {}), ...(Array.isArray(saved.revs) ? { revs: saved.revs.filter((x) => typeof x === 'string') } : {}), ...(isObj(saved.from) ? { from: saved.from } : {}) }
  } catch { return null }
}
type Read = (k: string) => string | null | undefined
/** The first of the given texts that can be read, or else what a new user starts with. */
const read = (k: string, ...from: Read[]): Saved | null => from.reduce<Saved | null>((found, text) => found ?? parse(k, text(k)), null) ?? fresh[k] ?? null
const readAll = (...from: Read[]): Doc => gather(Object.fromEntries(KEYS.map((k) => [k, read(k, ...from)])))
function remember(k: string, text: string | null, revs?: string[]): void {
  seen.set(k, text)
  parents.set(k, revs ?? [])
  if (text && revs?.length) history.set(k, [{ rev: revs[0], text }, ...(history.get(k) ?? []).filter((x) => x.rev !== revs[0])].slice(0, 10))
}
const [unsaved, before]: Read[] = [(k) => pending.get(k), (k) => seen.get(k)]
const write = ({ state, of }: Saved): string => JSON.stringify({ state, of, version: 1 })
const later = (ms: number) => { timer ??= setTimeout(flush, ms) }

/**
 * A tab that has not seen a switch yet can still save into the workspace that was left, after the list took its copy
 * of that one. Neither is newer than the other, so the two are joined.
 */
function rescue(d: Doc, text: Read): Doc {
  let { spaces } = d
  for (const k of INSIDE) {
    const live = parse(k, text(k))
    if (!live?.of || live.of === d.current) continue
    const from = parse('oc-workspaces', text('oc-workspaces'))?.from?.[k]
    const known = history.get(k)?.find((x) => x.rev === from && live.revs?.slice(1).includes(x.rev))
    const base = parse(k, known?.text)
    if (base?.of !== live.of) continue
    const part = (s: Saved) => gather({ [k]: s, 'oc-workspaces': { state: { list: [], current: live.of } } }).spaces[0].data
    spaces = spaces.map((x) => (x.id === live.of ? { ...x, data: merge(part(base), x.data, part(live)) as typeof x.data } : x))
  }
  return spaces === d.spaces ? d : { ...d, spaces }
}

/** Joins what another tab saved with what this one has not saved yet, and shows the result. */
function join(): void {
  const stored = new Map<string, string | null>()
  const revs = new Map<string, string[] | undefined>()
  /** What both tabs started from. */
  const shared = new Map(seen)
  let passed = false
  for (const k of KEYS) {
    const [now, old] = [localStorage.getItem(k), seen.get(k) ?? null]
    const saved = now === old ? null : parse(k, now)
    // Cleared or damaged is not a change to follow: this tab still has the good copy.
    stored.set(k, saved ? now : old)
    revs.set(k, saved?.revs)
    // Two tabs can save in the same instant, and then the later one never saw the other's. Go back to the last save it did see.
    const known = history.get(k)?.find((x) => saved?.revs?.includes(x.rev))
    if (known && known.text !== old) { shared.set(k, known.text); passed = true }
  }
  const theirMode = read('oc-settings', before)?.state.mode
  const theirLine = pending.has('oc-calculator') ? read('oc-calculator', before)?.state.input : own.input
  const { mode, input } = own
  if (pending.has('oc-settings')) own.mode = read('oc-settings', unsaved, before)?.state.mode
  if (pending.has('oc-calculator')) own.input = read('oc-calculator', unsaved, before)?.state.input
  const news = KEYS.some((k) => stored.get(k) !== (seen.get(k) ?? null))
  if (!news && same(mode, theirMode) && same(input, theirLine)) return

  const [was, mine] = [readAll((k) => shared.get(k), before), readAll(unsaved, before)]
  const there = news ? readAll((k) => stored.get(k), before) : was
  const theirs = rescue(there, (k) => stored.get(k))
  // Only a mode or line that changed in this tab counts. An older one must not replace the other tab's.
  if (same(mode, mine.settings.mode)) mine.settings = { ...mine.settings, mode: was.settings.mode }
  const line = (d: Doc) => d.spaces.find((x) => x.id === was.current)?.data
  const open = line(mine)
  if (open?.calc && same(input, open.calc.input)) open.calc = { ...open.calc, input: line(was)?.calc?.input ?? '' }

  const out = merge(was, mine, theirs) as Doc
  if (!out.spaces.some((x) => x.id === out.current)) out.current = out.spaces[0].id
  const [next, held] = [scatter(out), scatter(there)]
  // The copy of the open workspace inside the list is always behind, so it is no reason to save.
  const list = (d: Doc) => d.spaces.map((x) => (x.id === d.current ? { id: x.id, name: x.name } : x))
  const changed = (k: string) => (k === 'oc-workspaces' ? out.current !== there.current || !same(list(out), list(there)) : !same(next[k], held[k]))
  const dirty = pending.size > 0 || passed || theirs !== there
  pending.clear()
  if (dirty) for (const k of KEYS) if (next[k] && changed(k)) pending.set(k, write(next[k]))
  for (const k of KEYS) if (stored.get(k) !== (seen.get(k) ?? null)) remember(k, stored.get(k)!, revs.get(k))
  workspace = out.current
  const switched = out.current !== mine.current
  if (switched) own.input = out.spaces.find((x) => x.id === out.current)?.data.calc?.input ?? ''
  if (!news) return
  copying = true
  try { apply?.(out, switched) } finally { copying = false }
}

function flush() {
  if (timer) clearTimeout(timer)
  timer = null
  let blocked = false
  try { if (apply) join() } catch { blocked = true }
  // Twice, as a key that has shrunk can make room for one before it.
  for (let round = 0; round < 2 && pending.size; round++) for (const k of KEYS) {
    const v = pending.get(k)
    if (v === undefined) continue
    const revs = [uid(), ...(parents.get(k) ?? [])].slice(0, REVS)
    const from = k === 'oc-workspaces' ? `"from":${JSON.stringify(Object.fromEntries(INSIDE.map((x) => [x, parents.get(x)?.[0]])))},` : ''
    const text = `{"revs":${JSON.stringify(revs)},${from}${v.slice(1)}`
    try { localStorage.setItem(k, text); pending.delete(k); remember(k, text, revs) } catch {
      // Without its workspace saved, the rest would be taken for another one's.
      if (k === 'oc-workspaces') break
    }
  }
  // Storage full or blocked: keep working in memory, try again at the next change, and say so.
  if (!pending.size) told = -Infinity
  else if (Date.now() - told > RETELL && !(blocked && told > 0)) { told = Date.now(); whenFull() }
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush() })
}

/** Runs when saving fails, and now and then for as long as it keeps failing. */
export const onStorageFull = (run: () => void): void => { whenFull = run }

/** Lets this tab take in what others save. `run` puts the joined state on screen; nothing it sets is saved again. */
export function followTabs(start: Record<string, object>, run: (d: Doc, switched: boolean) => void): void {
  fresh = Object.fromEntries(Object.entries(start).map(([k, state]) => [k, { state: JSON.parse(JSON.stringify(state)) as Obj }]))
  own.mode ??= read('oc-settings', before)?.state.mode
  own.input ??= read('oc-calculator', before)?.state.input
  if (!apply) window.addEventListener('storage', (e) => { if (e.key && KEYS.includes(e.key)) later(50) })
  apply = run
}

/** localStorage with batched writes, so a slider animating at 60 fps does not hit the disk 60 times a second. */
export const storage = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each store asks for its own shape, which its cleaner produces
  getItem: (k: string): any => {
    try {
      const text = pending.get(k) ?? localStorage.getItem(k)
      let saved = parse(k, text)
      remember(k, text, saved?.revs)
      // Storage ran full in the middle of a switch: this belongs to the workspace before it, and the list has the right one.
      if (saved?.of && INSIDE.includes(k)) {
        const all = readAll((x) => localStorage.getItem(x))
        if (saved.of !== all.current) saved = scatter(all)[k]
      }
      if (k === 'oc-settings') own.mode = saved?.state.mode
      if (k === 'oc-calculator') own.input = saved?.state.input
      return saved && { ...saved, version: 1 }
    } catch { return null }
  },
  setItem: (k: string, value: { state: unknown }) => {
    if (copying) return
    if (k === 'oc-workspaces') workspace = (value.state as { current: string }).current
    workspace ??= (parse('oc-workspaces', seen.get('oc-workspaces'))?.state.current as string | undefined) ?? 'main'
    pending.set(k, JSON.stringify({ ...value, version: 1, ...(INSIDE.includes(k) ? { of: workspace } : {}) }))
    later(400)
  },
  removeItem: (k: string) => { pending.delete(k); try { localStorage.removeItem(k) } catch { /* blocked */ } },
}
