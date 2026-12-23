import { Minus, MoveHorizontal, Plus, SlidersHorizontal } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { Node, RelNode, Span } from '@/engine/ast'
import { walk } from '@/engine/ast'
import { changeOperator, fillSlots, hiddenOperator, nodeAt, operatorAt, relationAt, setNumber, setText, signedValue, stepFor } from '@/engine/edit'
import { formatNumber } from '@/engine/format'
import { nameLatex } from '@/engine/latex'
import { INV_TRIG, isConstant, TRIG } from '@/engine/names'
import { fmt, useT } from '@/i18n'
import { useBack } from '@/lib/back'
import { insets } from '@/lib/insets'
import { defaultSlider, numText, useEnv, useVars } from '@/store/variables'
import { Tex } from '../common/Tex'
import type { ActiveToken } from './EditableMath'

interface Props {
  token: ActiveToken
  src: string
  node: Node
  axes: ReadonlySet<string>
  anchor: RefObject<HTMLElement | null>
  onChange: (src: string, span: Span, fresh: boolean) => void
  onClose: (refocus?: boolean) => void
}

const FAMILIES = [
  [...TRIG], [...INV_TRIG], ['sinh', 'cosh', 'tanh'], ['arsinh', 'arcosh', 'artanh'], ['det', 'inv', 'transpose'], ['re', 'im', 'arg', 'conj'], ['ln', 'log', 'exp'], ['floor', 'ceil', 'round'], ['min', 'max', 'mean'], ['gcd', 'lcm'],
]
const PLAIN_NUMBER = /^-?(?:\d+\.?\d*|\.\d+)$/

/** The small card that opens on a token. Every change is applied at once, so results and plots follow along. */
export function TokenEditor({ token, src, node, axes, anchor, onChange, onClose }: Props) {
  const t = useT()
  const card = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const touched = useRef(false)
  const { kind, span } = token
  useBack(true, () => onClose(true))

  const change = (next: string, at: Span) => {
    if (next === src) return
    onChange(next, at, !touched.current)
    touched.current = true
  }

  // Follow the token: its position shifts as neighbouring digits come and go.
  useLayoutEffect(() => {
    const place = () => {
      const el = anchor.current?.querySelector(`[data-k="${kind}"][data-s="${span.start}"]`) ?? anchor.current
      const c = card.current
      if (!el || !c) return
      const r = el.getBoundingClientRect()
      // Sit under the whole line, answer included, so its effect stays visible while editing.
      const f = anchor.current?.closest('[data-frame]')?.getBoundingClientRect() ?? r
      const [w, h] = [c.offsetWidth, c.offsetHeight]
      const safe = insets()
      const floor = window.innerHeight - safe.bottom
      const above = f.bottom + h + 14 > floor && f.top - h - 14 > safe.top
      const fits = above || f.bottom + h + 14 <= floor
      // No room above or below, as on a phone held sideways: stand beside the line instead of on top of it.
      const beside = fits ? null : [f.right + 6, f.left - w - 6].find((x) => x >= 8 && x + w + 8 <= window.innerWidth) ?? null
      const left = beside ?? Math.min(Math.max(8, r.left + r.width / 2 - w / 2), window.innerWidth - w - 8)
      const top = above ? f.top - h - 6 : Math.max(safe.top + 4, Math.min(beside === null ? f.bottom + 6 : f.top, floor - h - 8))
      setPos((p) => (p && p.left === left && p.top === top ? p : { left, top }))
    }
    place()
    // Rows and results may still be settling into place, so keep up for a moment.
    const until = performance.now() + 350
    let frame = requestAnimationFrame(function follow() { place(); if (performance.now() < until) frame = requestAnimationFrame(follow) })
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [anchor, kind, span.start, span.end, src])

  useEffect(() => {
    const away = (e: PointerEvent) => {
      const el = e.target as Element
      if (card.current?.contains(el) || (anchor.current?.contains(el) && el.closest('[data-k]'))) return
      onClose()
    }
    document.addEventListener('pointerdown', away, true)
    return () => document.removeEventListener('pointerdown', away, true)
  }, [anchor, onClose])

  const op = kind === 'op' ? operatorAt(node, span.start) : kind === 'num' || kind === 'var' ? hiddenOperator(node, span.start) : null
  const body = () => {
    switch (kind) {
      case 'num': return <NumberBody {...{ src, span, change, onClose }} />
      case 'var': return <VariableBody {...{ src, span, node, axes, change, onClose }} />
      case 'slot': case 'hole': return <BlankBody {...{ src, span, node, kind, change, onClose }} />
      case 'op': return null
      case 'rel': return <RelationBody {...{ src, node: relationAt(node, span.start), change, onClose }} />
      case 'fn': return <FunctionBody {...{ src, span, change, onClose }} />
      default: return null
    }
  }
  const title = { num: t.editor.number, var: t.editor.value, slot: t.editor.blank, hole: t.editor.blank, op: t.editor.operator, rel: t.editor.relation, fn: t.editor.func, sign: '', paren: '' }[kind]

  return createPortal(
    <div
      ref={card}
      role="dialog"
      aria-label={title}
      className="float fixed z-[70] flex min-w-44 max-w-[min(21rem,calc(100vw-1rem))] flex-col gap-2 p-2.5 text-ink"
      style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, opacity: pos ? 1 : 0 }}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape') { e.preventDefault(); onClose(true) }
      }}
    >
      {body()}
      {op && (
        <div role="group" aria-label={t.editor.operator} dir="ltr" className="flex gap-1">
          {(['+', '-', '*', '/', '^'] as const).map((o) => (
            <button
              key={o} type="button" className="btn btn-icon flex-1 text-lg" aria-pressed={op.op === o}
              onClick={() => { change(changeOperator(src, node, op, o), span); onClose() }}
            >
              {{ '+': '+', '-': '−', '*': '×', '/': '÷', '^': 'xʸ' }[o]}
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body,
  )
}

interface BodyProps { src: string; span: Span; change: (src: string, at: Span) => void; onClose: (refocus?: boolean) => void }

function NumberBody({ src, span, change, onClose }: BodyProps) {
  const t = useT()
  const input = useRef<HTMLInputElement>(null)
  const value = signedValue(src, span)
  const [draft, setDraft] = useState<string | null>(null)
  const step = stepFor(src.slice(span.start, span.end))
  const defs = useVars((s) => s.defs)
  useEffect(() => { input.current?.focus(); input.current?.select() }, [])

  const write = (v: number, s = step) => {
    const e = setNumber(src, span, Math.round(v / s) * s, s)
    change(e.src, e.span)
    setDraft(null)
  }
  const type = (raw: string) => {
    setDraft(raw)
    const s = raw.trim().replace('−', '-')
    if (!PLAIN_NUMBER.test(s)) return
    // Keep the digits exactly as typed so "2.50" stays editable.
    const e = setNumber(src, span, Number(s), stepOf(s))
    change(e.src, e.span)
  }
  const finish = () => {
    if (draft?.trim() && !PLAIN_NUMBER.test(draft.trim().replace('−', '-'))) {
      const e = setText(src, span, draft)
      change(e.src, e.span)
    }
    onClose(true)
  }

  // Scrub strip: pointer distance from where the drag began, not from the strip's centre.
  const scrub = useRef<{ x: number; v: number } | null>(null)
  return (
    <>
      <div dir="ltr" className="flex items-center gap-1">
        <button type="button" className="btn btn-icon" aria-label={t.editor.decrease} onClick={() => write(value - step)}><Minus size={16} /></button>
        <input
          ref={input} className="field field-math min-w-0 text-center text-lg" inputMode="decimal" aria-label={t.editor.number} autoComplete="off"
          value={draft ?? numText(value)}
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); finish() }
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault()
              write(value + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1))
            }
          }}
        />
        <button type="button" className="btn btn-icon" aria-label={t.editor.increase} onClick={() => write(value + step)}><Plus size={16} /></button>
      </div>
      <div
        className="sheet flex h-8 cursor-ew-resize touch-none items-center justify-center gap-2 rounded-ctl border border-line text-xs text-ink-2 select-none"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); scrub.current = { x: e.clientX, v: value } }}
        onPointerMove={(e) => {
          if (!scrub.current) return
          const k = e.shiftKey ? 10 : 1
          write(scrub.current.v + Math.round((e.clientX - scrub.current.x) / 5) * step * k)
        }}
        onPointerUp={() => { scrub.current = null }}
        onPointerCancel={() => { scrub.current = null }}
      >
        <MoveHorizontal size={14} aria-hidden /> {t.editor.scrub}
      </div>
      <div>
        <div className="mb-1 text-xs text-ink-2">{t.editor.swap}</div>
        <div dir="ltr" className="flex flex-wrap gap-1">
          {[...new Set([...defs.map((d) => d.name), 'a', 'b', 'x'])].slice(0, 8).map((name) => (
            <button
              key={name} type="button" className="btn btn-sm min-w-8"
              onClick={() => {
                // Give a brand-new name the number it replaces, so nothing jumps.
                const v = useVars.getState()
                if (!v.defs.some((d) => d.name === name) && name !== 'x') v.setVar(name, src.slice(span.start, span.end), defaultSlider(Math.abs(value)))
                change(setText(src, span, name).src, span)
                onClose()
              }}
            ><Tex>{nameLatex(name)}</Tex></button>
          ))}
        </div>
      </div>
    </>
  )
}
const stepOf = (s: string): number => { const d = s.split('.')[1]; return d === undefined ? 1 : 10 ** -d.length }

function VariableBody({ src, span, node, axes, onClose }: BodyProps & { node: Node; axes: ReadonlySet<string> }) {
  const t = useT()
  const n = nodeAt(node, 'var', span.start)
  const name = n?.type === 'var' ? n.name : src.slice(span.start, span.end)
  const def = useVars((s) => s.defs.find((d) => d.name === name))
  const { setVar, setSlider } = useVars.getState()
  const { env, results } = useEnv()
  const [draft, setDraft] = useState<string | null>(null)
  let uses = 0
  walk(node, (x) => { if (x.type === 'var' && x.name === name) uses++ })

  if (isConstant(name) || name === 'i') {
    return <p className="text-sm">{fmt(t.editor.constant, { name })}{isConstant(name) && <span dir="ltr" className="mt-1 block font-mono text-ink-2">{formatNumber(name === '∞' ? Infinity : name === 'π' ? Math.PI : name === 'e' ? Math.E : (1 + Math.sqrt(5)) / 2)}</span>}</p>
  }
  // Ans always follows the line above; a variable of that name would hide it.
  if (name === 'Ans') return <p className="text-sm">{t.keys.ans}</p>
  if (axes.has(name) && !def) return <p className="max-w-56 text-sm">{fmt(t.editor.independent, { name })}</p>

  const live = env.vars[name]
  const plain = typeof live === 'number' ? live : null
  const save = () => { if (draft?.trim()) setVar(name, draft.trim()); onClose(true) }
  return (
    <>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <Tex className="text-lg">{nameLatex(name)}</Tex>
        <span className="text-xs text-ink-2">{fmt(t.editor.used, { n: uses })}</span>
      </div>
      <form dir="ltr" className="flex gap-1" onSubmit={(e) => { e.preventDefault(); save() }}>
        <input
          autoFocus className="field field-math min-w-0" aria-label={fmt(t.editor.fill, { name })} value={draft ?? def?.expr ?? ''} placeholder="3" autoComplete="off"
          onChange={(e) => { setDraft(e.target.value); if (def && PLAIN_NUMBER.test(e.target.value.trim())) setVar(name, e.target.value.trim()) }}
        />
        <button type="submit" className="btn btn-primary">{def ? t.editor.apply : t.editor.define}</button>
      </form>
      {results.get(name)?.error && <p className="text-xs text-danger">{t.errors[results.get(name)!.error!.code].title}</p>}
      {def?.slider && plain !== null && (
        <input type="range" className="range" aria-label={name} min={def.slider.min} max={def.slider.max} step={def.slider.step} value={plain} onChange={(e) => { setVar(name, e.target.value); setDraft(null) }} />
      )}
      <button
        type="button" className="btn btn-sm self-start"
        onClick={() => {
          if (def?.slider) setSlider(name, undefined)
          else { const v = plain ?? 1; if (!def || !PLAIN_NUMBER.test(def.expr)) { setVar(name, numText(v)); setDraft(null) } setSlider(name, defaultSlider(v)) }
        }}
      >
        <SlidersHorizontal size={14} aria-hidden /> {def?.slider ? t.editor.sliderOff : t.editor.slider}
      </button>
    </>
  )
}

function BlankBody({ src, span, node, kind, change, onClose }: BodyProps & { node: Node; kind: 'slot' | 'hole' }) {
  const t = useT()
  const [draft, setDraft] = useState('')
  const n = kind === 'slot' ? nodeAt(node, 'slot', span.start) : null
  const name = n?.type === 'slot' ? n.name : ''
  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(e) => {
        e.preventDefault()
        if (!draft.trim()) return
        change(kind === 'slot' ? fillSlots(src, node, name, span, draft) : setText(src, span, draft).src, span)
        onClose()
        // Move on to the next blank, so a template can be filled without the mouse.
        requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector<HTMLElement>('.editable [data-k="slot"]')?.click()))
      }}
    >
      <label className="text-sm">{name ? fmt(t.editor.fill, { name }) : t.editor.blank}
        <span dir="ltr" className="mt-1 flex gap-1">
          <input autoFocus className="field field-math min-w-0" value={draft} onChange={(e) => setDraft(e.target.value)} autoComplete="off" />
          <button type="submit" className="btn btn-primary">{t.editor.apply}</button>
        </span>
      </label>
    </form>
  )
}

function RelationBody({ src, node, change, onClose }: Omit<BodyProps, 'span'> & { node: RelNode | null }) {
  if (!node) return null
  return (
    <div dir="ltr" className="flex gap-1">
      {(['=', '<', '<=', '>', '>='] as const).map((o) => (
        <button key={o} type="button" className="btn btn-icon flex-1 text-lg" aria-pressed={node.op === o} onClick={() => { change(src.slice(0, node.opSpan.start) + o + src.slice(node.opSpan.end), node.opSpan); onClose() }}>
          {{ '=': '=', '<': '<', '<=': '≤', '>': '>', '>=': '≥' }[o]}
        </button>
      ))}
    </div>
  )
}

function FunctionBody({ src, span, change, onClose }: BodyProps) {
  const cur = src.slice(span.start, span.end)
  const family = FAMILIES.find((f) => f.includes(cur)) ?? FAMILIES[0]
  return (
    <div dir="ltr" className="grid grid-cols-3 gap-1">
      {family.map((f) => (
        <button key={f} type="button" className="btn btn-sm font-mono" aria-pressed={f === cur} onClick={() => { change(src.slice(0, span.start) + f + src.slice(span.end), { start: span.start, end: span.start + f.length }); onClose() }}>{f}</button>
      ))}
    </div>
  )
}
