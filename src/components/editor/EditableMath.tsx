import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Node, Span } from '@/engine/ast'
import { walk } from '@/engine/ast'
import { setNumber, signedValue, stepFor } from '@/engine/edit'
import type { Diagnostic } from '@/engine/errors'
import { toLatex, type TokenKind } from '@/engine/latex'
import { useT } from '@/i18n'
import { useVars } from '@/store/variables'
import { renderTex } from '../common/Tex'
import { TokenEditor } from './TokenEditor'

/** `session` stays put while the token is edited, so the open card keeps its focus as spans shift. */
export interface ActiveToken { kind: TokenKind; span: Span; session?: number }

interface Props {
  src: string
  node: Node
  /** Unparsed remainder after a stray bracket, shown as plain text. */
  tail?: string
  diagnostics?: readonly Diagnostic[]
  /** `fresh` marks the first change of an interaction, so undo treats one drag as one step. */
  onChange: (src: string, fresh: boolean) => void
  /** Letters that vary (graph axes) and therefore take no value here. */
  axes?: ReadonlySet<string>
  className?: string
  display?: boolean
}

const NO_AXES: ReadonlySet<string> = new Set()
let sessions = 0
const readToken = (el: Element): ActiveToken => {
  const d = (el as HTMLElement).dataset
  return { kind: d.k as TokenKind, span: { start: Number(d.s), end: Number(d.e) } }
}

/** A typeset equation in which every number, name and operator can be clicked and changed. */
export const EditableMath = memo(function EditableMath({ src, node, tail = '', diagnostics, onChange, axes = NO_AXES, className = '', display = true }: Props) {
  const t = useT()
  const box = useRef<HTMLSpanElement>(null)
  const [active, setActive] = useState<ActiveToken | null>(null)
  const highlight = useVars((s) => s.highlight)
  const html = useMemo(() => renderTex(toLatex(node, true), display), [node, display])
  const names = useMemo(() => {
    const m = new Map<number, string>()
    walk(node, (n) => { if (n.type === 'var') m.set(n.span.start, n.name) })
    return m
  }, [node])

  // KaTeX gives us plain spans; make them reachable by keyboard and paint their state.
  useLayoutEffect(() => {
    const root = box.current
    if (!root) return
    root.querySelectorAll('[aria-hidden]').forEach((e) => e.removeAttribute('aria-hidden'))
    root.querySelectorAll<HTMLElement>('[data-k]').forEach((el) => {
      const { kind, span } = readToken(el)
      if (kind !== 'paren' && !el.querySelector('[data-k]')) {
        el.tabIndex = 0
        el.setAttribute('role', 'button')
        el.setAttribute('aria-label', kind === 'slot' ? t.editor.blank : src.slice(span.start, span.end) || t.editor.blank)
      }
      const touches = (d: Diagnostic) => (d.span.end > d.span.start ? span.start < d.span.end && span.end > d.span.start : kind === 'hole' && span.start === d.span.start)
      el.classList.toggle('tok-err', !!diagnostics?.some((d) => d.severity === 'error' && touches(d)))
      el.classList.toggle('tok-warn', !!diagnostics?.some((d) => d.severity === 'warning' && d.span.end - d.span.start < src.length && touches(d)))
      el.classList.toggle('tok-on', !!active && active.kind === kind && active.span.start === span.start)
      el.classList.toggle('tok-hl', kind === 'var' && highlight !== null && names.get(span.start) === highlight)
    })
  }, [html, diagnostics, active, highlight, names, src, t])

  const close = useCallback((refocus = false) => {
    setActive((a) => {
      if (refocus && a) requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-k="${a.kind}"][data-s="${a.span.start}"]`)?.focus())
      return null
    })
    useVars.getState().setHighlight(null)
  }, [])

  const open = (el: Element) => {
    const tok = readToken(el)
    if (tok.kind === 'paren' || tok.kind === 'sign') return
    setActive({ ...tok, session: ++sessions })
    useVars.getState().setHighlight(tok.kind === 'var' ? (names.get(tok.span.start) ?? null) : null)
  }

  // Press and drag on a number to scrub it; a press without movement is a click.
  const drag = useRef<{ x: number; id: number; value: number; step: number; src: string; span: Span; moved: boolean; el: Element } | null>(null)
  const latest = useRef({ src, onChange })
  useEffect(() => { latest.current = { src, onChange } })

  const onPointerDown = (e: React.PointerEvent) => {
    const el = (e.target as Element).closest('[data-k]')
    if (!el || e.button !== 0) return
    const tok = readToken(el)
    if (tok.kind !== 'num') return
    drag.current = { x: e.clientX, id: e.pointerId, value: signedValue(src, tok.span), step: stepFor(src.slice(tok.span.start, tok.span.end)), src, span: tok.span, moved: false, el }
  }
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current
      if (!d || e.pointerId !== d.id) return
      const dx = e.clientX - d.x
      if (!d.moved && Math.abs(dx) < 5) return
      const first = !d.moved
      d.moved = true
      document.body.style.cursor = 'ew-resize'
      const k = e.shiftKey ? 10 : e.altKey ? 0.1 : 1
      const next = setNumber(d.src, d.span, d.value + Math.round(dx / 6) * d.step * k, Math.min(d.step, d.step * k))
      if (next.src !== latest.current.src) latest.current.onChange(next.src, first)
    }
    const up = (e: PointerEvent) => {
      const d = drag.current
      if (!d || e.pointerId !== d.id) return
      document.body.style.cursor = ''
      if (!d.moved) drag.current = null
      // Leave a marker for the click event that follows a drag.
      else setTimeout(() => { drag.current = null })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [])

  return (
    <span className={`editable math relative inline-block select-none ${className}`} dir="ltr">
      <span
        ref={box}
        role="group"
        aria-label={t.calc.display}
        onPointerDown={onPointerDown}
        onClick={(e) => {
          if (drag.current?.moved) return
          const el = (e.target as Element).closest('[data-k]')
          if (el) { e.stopPropagation(); open(el) }
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return
          const el = (e.target as Element).closest('[data-k]')
          if (el) { e.preventDefault(); e.stopPropagation(); open(el) }
        }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {tail && <span className="ms-1 font-mono text-danger underline decoration-wavy">{tail}</span>}
      {active && (
        <TokenEditor
          key={active.session}
          token={active}
          src={src}
          node={node}
          axes={axes}
          anchor={box}
          onChange={(next, span, fresh) => { onChange(next, fresh); setActive((a) => a && { ...a, span }) }}
          onClose={close}
        />
      )}
    </span>
  )
})
