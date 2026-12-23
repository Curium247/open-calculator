import { AreaChart, Calculator, Copy, EllipsisVertical, Eye, EyeOff, Plus, Slash, Spline, Trash2 } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { evaluateLine } from '@/engine/calc'
import { formatNumber } from '@/engine/format'
import { nameLatex, toLatex } from '@/engine/latex'
import { parse } from '@/engine/parser'
import { useT } from '@/i18n'
import { inspect, openSharedGraph } from '@/lib/actions'
import { useGraph, type GraphItem } from '@/store/graph'
import { useSettings } from '@/store/settings'
import { currentEnv, defaultSlider, useEnv, useVars } from '@/store/variables'
import { Menu } from '../common/Menu'
import { NumberField } from '../common/NumberField'
import { Tex } from '../common/Tex'
import { EditableMath } from '../editor/EditableMath'
import { ErrorHelper } from '../error-helper/ErrorHelper'
import { VariableRow } from '../variables/VariablesPanel'
import { Samples } from '../app/Samples'
import { areaBetween, asFunction, plotOf, signedArea, slopeOf, type FunctionCurve } from './live'

const AXES = new Set(['x', 'y', 't', 'r', 'θ'])
/** "a = 3" typed among the graphs is a value, not a curve. */
const assignment = (src: string): { name: string; expr: string } | null => {
  const m = /^\s*([A-Za-z\u0391-\u03c9]\w*)\s*=\s*(.+)$/.exec(src)
  if (!m || AXES.has(m[1])) return null
  const line = evaluateLine(src, currentEnv().env)
  return line.outcome.kind === 'assign' ? { name: line.outcome.name, expr: line.outcome.expr } : null
}

export function ExpressionList() {
  const t = useT()
  const items = useGraph((s) => s.items)
  const defs = useVars((s) => s.defs)
  const [draft, setDraft] = useState('')
  const sliders = defs.filter((d) => d.slider)
  const node = useMemo(() => (draft.trim() ? parse(draft, new Set(defs.map((d) => d.name))).node : null), [draft, defs])

  const add = () => {
    const src = draft.trim()
    if (!src) return
    // A pasted share link opens the graph it holds.
    if (openSharedGraph(src)) { setDraft(''); return }
    const a = assignment(src)
    if (a) {
      const n = Number(a.expr)
      useVars.getState().setVar(a.name, a.expr, Number.isFinite(n) ? defaultSlider(n) : undefined)
    } else {
      useGraph.getState().add(src)
      // A distribution would go on hiding the new curve.
      useGraph.getState().setStats({ mode: 'off' })
      // A curve against x is almost always meant in radians.
      if (/sin|cos|tan/.test(src) && !items.length && useSettings.getState().angle === 'DEG') useSettings.getState().set({ angle: 'RAD' })
    }
    setDraft('')
  }

  return (
    <div className="flex flex-col">
      <form className="border-b border-line p-3" onSubmit={(e) => { e.preventDefault(); add() }}>
        <div className="flex gap-1.5" dir="ltr">
          <input id="graph-input" className="field field-math min-w-0" value={draft} placeholder={t.graph.placeholder} aria-label={t.graph.add} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={(e) => setDraft(e.target.value)} />
          <button type="submit" className="btn btn-primary btn-icon" aria-label={t.graph.add} title={t.graph.add}><Plus size={18} /></button>
        </div>
        {node && <div className="overflow-x-auto overflow-y-hidden px-1 pt-2" dir="ltr"><Tex display>{toLatex(node)}</Tex></div>}
      </form>
      {!items.length && (
        <div className="p-4">
          <h3 className="font-semibold">{t.graph.emptyTitle}</h3>
          <p className="mb-3 text-sm text-ink-2">{t.graph.emptyBody}</p>
          <Samples graphOnly />
        </div>
      )}
      <ul><AnimatePresence initial={false}>{items.map((i) => <Row key={i.id} item={i} />)}</AnimatePresence></ul>
      {sliders.length > 0 && (
        <section className="border-b border-line" aria-label={t.vars.slider}>
          <ul className="divide-y divide-line">{sliders.map((d) => <VariableRow key={d.name} def={d} compact />)}</ul>
        </section>
      )}
    </div>
  )
}

function Row({ item }: { item: GraphItem }) {
  const t = useT()
  const { env } = useEnv()
  const selected = useGraph((s) => s.selected === item.id)
  const items = useGraph((s) => s.items)
  const { update, remove, select, add } = useGraph.getState()
  const plot = plotOf(item.src, env)
  const fn = asFunction(plot)
  const color = `var(--c${item.color % 8})`
  const { missing } = plot
  const others = items.filter((i) => i.id !== item.id && asFunction(plotOf(i.src, env)))
  const other = item.between ? asFunction(plotOf(items.find((i) => i.id === item.between?.id)?.src ?? '', env)) : null
  const slope = fn && (item.derivative || item.tangent !== null) ? slopeOf(fn, env.angle) : null
  /** A round number at the given fraction of the canvas, counted from its middle; read when clicked, since rows do not follow the view. */
  const near = (k: number) => {
    const { view, size } = useGraph.getState()
    const width = (size.w || 600) * view.ux
    const step = 10 ** Math.floor(Math.log10(width / 10))
    return Number((Math.round((view.cx + width * k) / step) * step).toPrecision(12))
  }
  // Text-field edits arrive per keystroke; group them into one undo step per visit.
  const typing = useRef(false)

  return (
    <motion.li
      layout="position" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={{ duration: 0.18 }}
      className={`relative border-b border-line ${selected ? 'bg-accent-soft/40' : ''}`}
      // Not on press: selecting collapses the row above, which would slide a button out from under the pointer.
      onClick={() => { if (!selected) select(item.id) }} onFocus={(e) => { if (!selected && e.target.matches(':focus-visible')) select(item.id) }}
    >
      <span aria-hidden className="absolute inset-y-0 start-0 w-1" style={{ background: item.visible ? color : 'transparent' }} />
      <div className="flex items-center gap-1 ps-2.5 pe-1" data-frame>
        <button type="button" className="btn btn-ghost btn-sm btn-icon" style={{ color }} aria-pressed={item.visible} aria-label={item.visible ? t.graph.hide : t.graph.show} title={item.visible ? t.graph.hide : t.graph.show} onClick={() => update(item.id, { visible: !item.visible })}>
          {item.visible ? <Eye size={17} /> : <EyeOff size={17} className="text-ink-2" />}
        </button>
        <div className={`min-w-0 flex-1 overflow-x-auto overflow-y-hidden px-1.5 py-2.5 text-lg ${item.visible ? '' : 'opacity-55'}`} dir="ltr">
          {plot.node && <EditableMath src={item.src} node={plot.node} diagnostics={plot.diagnostics} axes={AXES} onChange={(src, fresh) => update(item.id, { src }, !fresh)} />}
        </div>
        <Menu
          className="btn btn-ghost btn-sm btn-icon" label={t.common.more} trigger={<EllipsisVertical size={16} />}
          items={[
            { label: t.graph.inspect, icon: <Calculator size={16} />, onSelect: () => inspect(fn ? toSource(item.src, fn) : item.src) },
            { label: t.graph.duplicate, icon: <Copy size={16} />, onSelect: () => add(item.src) },
            { label: t.graph.remove, icon: <Trash2 size={16} />, danger: true, onSelect: () => remove(item.id) },
          ]}
        />
      </div>
      {selected && (
        <div className="flex flex-col gap-2 ps-4 pe-3 pb-3">
          <input
            className="field field-math !min-h-9 text-sm" value={item.src} aria-label={t.common.edit} autoComplete="off" autoCapitalize="off" spellCheck={false}
            onFocus={() => { typing.current = false }} onChange={(e) => { update(item.id, { src: e.target.value }, typing.current); typing.current = true }}
          />
          {plot.node && !plot.curve && !missing.length && !plot.diagnostics.some((d) => d.severity === 'error') && !plot.diagnostics.some((d) => d.code === 'EQ_MISSING_SIDE') && <p className="text-sm text-ink-2">{t.graph.unsupported}</p>}
          {fn && (
            <>
              <div className="flex flex-wrap gap-1">
                <Tool on={item.derivative} icon={<Spline size={14} />} label={t.graph.derivative} onClick={() => update(item.id, { derivative: !item.derivative })} />
                <Tool on={item.tangent !== null} icon={<Slash size={14} />} label={t.graph.tangent} onClick={() => update(item.id, { tangent: item.tangent === null ? near(0.12) : null })} />
                <Tool on={!!item.integral} icon={<AreaChart size={14} />} label={t.graph.integral} onClick={() => update(item.id, { integral: item.integral ? null : [near(-0.1), near(0.1)] })} />
                {others.length > 0 && <Tool on={!!item.between} icon={<AreaChart size={14} />} label={t.graph.between} onClick={() => update(item.id, { between: item.between ? null : { id: others[0].id, a: near(-0.1), b: near(0.1) } })} />}
              </div>
              {item.derivative && <div className="overflow-x-auto overflow-y-hidden px-1 py-1" dir="ltr"><Tex>{slope?.node ? `y'=${toLatex(slope.node)}` : "y'"}</Tex></div>}
              {item.tangent !== null && slope && (
                <Row2 label={t.graph.at} fields={[[item.tangent, (v) => update(item.id, { tangent: v }, true), t.graph.at]]} out={[[t.graph.slope, slope.f(item.tangent)]]} />
              )}
              {item.integral && (
                <Row2
                  label={t.common.from} fields={[[item.integral[0], (v) => update(item.id, { integral: [v, item.integral![1]] }, true), t.common.from], [item.integral[1], (v) => update(item.id, { integral: [item.integral![0], v] }, true), t.common.to]]}
                  out={[[t.graph.signed, signedArea(fn.f, ...item.integral)], [t.graph.area, areaBetween(fn.f, () => 0, ...item.integral)]]}
                />
              )}
              {item.between && (
                <>
                  {others.length > 1 && (
                    <label className="flex items-center gap-2 text-sm text-ink-2">{t.graph.pickOther}
                      <select className="field field-math !min-h-9 text-sm" value={item.between.id} onChange={(e) => update(item.id, { between: { ...item.between!, id: e.target.value } })}>
                        {others.map((o) => <option key={o.id} value={o.id}>{o.src}</option>)}
                      </select>
                    </label>
                  )}
                  {other && (
                    <Row2
                      label={t.common.from} fields={[[item.between.a, (v) => update(item.id, { between: { ...item.between!, a: v } }, true), t.common.from], [item.between.b, (v) => update(item.id, { between: { ...item.between!, b: v } }, true), t.common.to]]}
                      out={[[t.graph.area, areaBetween(fn.f, other.f, item.between.a, item.between.b)]]}
                    />
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}
      {missing.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 ps-4 pe-3 pb-3 text-sm">
          <span className="text-ink-2">{t.graph.needSliders}</span>
          {missing.map((n) => <button key={n} type="button" className="btn btn-sm" onClick={() => useVars.getState().setVar(n, '1', defaultSlider(1))}><Tex>{nameLatex(n)}</Tex></button>)}
          {missing.length > 1 && <button type="button" className="btn btn-sm btn-primary" onClick={() => missing.forEach((n) => useVars.getState().setVar(n, '1', defaultSlider(1)))}>{t.graph.addAll}</button>}
        </div>
      )}
      <ErrorHelper className="px-3 pb-2 empty:hidden" src={item.src} diagnostics={plot.diagnostics.filter((d) => d.code !== 'CONSTANT_PLOT' || selected)} onChange={(src) => update(item.id, { src })} />
    </motion.li>
  )
}

/** Turns "y = x² − 4" into the bare "x² − 4 = 0" a student would want solved or evaluated. */
const toSource = (src: string, { body }: FunctionCurve): string => `${src.slice(body.span.start, body.span.end)} = 0`

const Tool = ({ on, icon, label, onClick }: { on: boolean; icon: ReactNode; label: string; onClick: () => void }) => (
  <button type="button" className="btn btn-sm" aria-pressed={on} onClick={onClick}>{icon}{label}</button>
)

type FieldDef = [value: number, set: (v: number) => void, label: string]
function Row2({ label, fields, out }: { label: string; fields: FieldDef[]; out: [string, number][] }) {
  const t = useT()
  const id = useId()
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <label htmlFor={id} className="text-ink-2">{label}</label>
      {fields.map(([v, set, name], i) => (
        <span key={i} className="contents">
          {i > 0 && <span className="text-ink-2">{t.common.to}</span>}
          <NumberField id={i ? undefined : id} aria-label={name} className="!min-h-8 !w-20 text-sm" value={v} onChange={set} />
        </span>
      ))}
      {out.map(([k, v]) => <span key={k} className="ms-1">{k} <span dir="ltr" className="font-mono font-medium text-accent">{Number.isFinite(v) ? formatNumber(v, 7) : t.graph.undefinedHere}</span></span>)}
    </div>
  )
}

/** Focuses the equation box when the graph opens on a desktop. */
export function useFocusGraphInput(active: boolean): void {
  useEffect(() => { if (active && window.matchMedia('(pointer: fine)').matches) document.getElementById('graph-input')?.focus({ preventScroll: true }) }, [active])
}
