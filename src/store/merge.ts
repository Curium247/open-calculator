import type { CustomFormula } from './formulas'
import { isObj, type Obj } from './clean'
import type { Snapshot, Workspace } from './workspaces'

/**
 * Two tabs can change the saved state at the same time. This joins their changes the way
 * version control does: from what both started with, what each has now decides who changed what.
 */

/**
 * What one key in local storage holds. `of` is the workspace that calculator, variables and graph belong to.
 * `revs` names this save and the ones it was built on, newest first. `from` names, for the list of workspaces,
 * the calculator, variables and graph saves that its copies were made after.
 */
export interface Saved { state: Obj; of?: string; revs?: string[]; from?: Obj }
export type SavedAll = Record<string, Saved | null>

type Space = Omit<Workspace, 'data'> & { data: Partial<Snapshot> }
export interface Doc { settings: Obj; display: Obj; custom: CustomFormula[]; spaces: Space[]; current: string }

/** Everything as one document, with each workspace holding its own latest contents. */
export function gather(all: SavedAll): Doc {
  const w = (all['oc-workspaces']?.state ?? { list: [], current: 'main' }) as unknown as { list: Workspace[]; current: string }
  const spaces: Space[] = w.list.map((x) => ({ ...x, data: { ...x.data } }))
  if (!spaces.some((x) => x.id === w.current)) spaces.unshift({ id: w.current, name: '', savedAt: 0, data: {} })
  const put = (key: string, set: (d: Partial<Snapshot>, state: Obj) => void) => {
    const s = all[key]
    // Written for another workspace, it is older than what the list has for this one.
    if (s && (s.of ?? w.current) === w.current) set(spaces.find((x) => x.id === w.current)!.data, s.state)
  }
  let display: Obj = {}
  put('oc-calculator', (d, s) => { d.calc = s as unknown as Snapshot['calc'] })
  put('oc-variables', (d, s) => { d.vars = s.defs as Snapshot['vars'] })
  put('oc-graph', (d, { grid, features, ...s }) => { d.graph = s as unknown as Snapshot['graph']; display = { grid, features } })
  return { settings: all['oc-settings']?.state ?? {}, display, custom: (all['oc-formulas']?.state.custom ?? []) as CustomFormula[], spaces, current: w.current }
}

/** The reverse: what each key should hold. */
export function scatter(d: Doc): SavedAll {
  const { calc, vars, graph } = d.spaces.find((x) => x.id === d.current)!.data
  const part = (state: Obj | undefined): Saved | null => (state ? { state, of: d.current } : null)
  return {
    'oc-settings': { state: d.settings }, 'oc-formulas': { state: { custom: d.custom } },
    'oc-workspaces': { state: { list: d.spaces, current: d.current } },
    'oc-calculator': part(calc as unknown as Obj), 'oc-variables': part(vars && { defs: vars }), 'oc-graph': part(graph && { ...graph, ...d.display }),
  }
}

/** Equal in content; a missing field and an undefined one count as the same. */
export function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]))
  return isObj(a) && isObj(b) && Object.keys({ ...a, ...b }).every((k) => same(a[k], b[k]))
}

const keyOf = (x: unknown): string | null => (!isObj(x) ? null : typeof x.id === 'string' ? x.id : typeof x.name === 'string' ? x.name : null)
const keyed = (x: unknown): x is Obj[] => Array.isArray(x) && x.every((i) => keyOf(i) !== null)
/** Half of one tab's and half of the other's would make no sense here. */
const WHOLE = new Set(['view', 'slider', 'between', 'stats', 'ansValue', 'units'])

/** As it was, or a slider that only moved, perhaps by itself. */
const idle = (x: Obj, old?: Obj) => same(x, old) || (!!x.slider && same({ ...x, expr: 0 }, { ...old, expr: 0 }))

/** Where both changed the very same thing, `mine` wins; a change wins over a removal, unless it is just a slider moving. */
export function merge(base: unknown, mine: unknown, theirs: unknown): unknown {
  if (same(mine, base)) return theirs
  if (same(theirs, base) || same(mine, theirs)) return mine
  if (keyed(mine) && keyed(theirs)) {
    const old = new Map((keyed(base) ? base : []).map((x) => [keyOf(x), x]))
    const other = new Map(theirs.map((x) => [keyOf(x), x]))
    const here = new Set(mine.map(keyOf))
    return [
      ...mine.flatMap((x) => { const k = keyOf(x); const o = other.get(k); return o ? [merge(old.get(k), x, o)] : idle(x, old.get(k)) ? [] : [x] }),
      ...theirs.filter((x) => { const k = keyOf(x); return !here.has(k) && !idle(x, old.get(k)) }),
    ]
  }
  if (isObj(mine) && isObj(theirs)) {
    const b = isObj(base) ? base : {}
    return Object.fromEntries(Object.keys({ ...theirs, ...mine }).map((k) => [k, WHOLE.has(k) ? (same(mine[k], b[k]) ? theirs[k] : mine[k]) : merge(b[k], mine[k], theirs[k])]))
  }
  return mine
}
