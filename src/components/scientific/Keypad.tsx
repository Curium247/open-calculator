import { ArrowLeft, ArrowRight, Delete } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useMedia } from '@/hooks/useMedia'
import { useT, type Dict } from '@/i18n'
import { tick } from '@/lib/sound'
import { selection, useCalc, useLiveResult, valueOf } from '@/store/calculator'
import { useSettings } from '@/store/settings'
import { useVars } from '@/store/variables'
import { Segmented } from '../common/Segmented'
import { Tex } from '../common/Tex'

interface Key { face: ReactNode; label?: string; run: () => void; kind?: 'num' | 'fn' | 'op' | 'go'; span?: number; pressed?: boolean; disabled?: boolean }

const ins = (text: string, back = 0) => () => useCalc.getState().insert(text, back)
const T = (s: string) => <Tex>{s}</Tex>

/** Wraps what sits just before the caret, so "3" then x² gives 3², and a power of nothing still works. */
const num = (d: string): Key => ({ face: d, run: ins(d), kind: 'num' })

function functionKeys(t: Dict, inverse: boolean, setInverse: (v: boolean) => void): Key[] {
  const trig = (f: string): Key => (inverse ? { face: T(`\\${f}^{-1}`), label: `arc${f}`, run: ins(`arc${f}(`) } : { face: T(`\\${f}`), label: f, run: ins(`${f}(`) })
  return [
    { face: T(inverse ? '\\sin' : '\\sin^{-1}'), label: t.keys.second, run: () => setInverse(!inverse), pressed: inverse },
    trig('sin'), trig('cos'), trig('tan'),
    { face: T('\\pi'), label: 'π', run: ins('π') }, { face: T('e'), label: 'e', run: ins('e') },

    { face: T('x^2'), label: t.keys.square, run: ins('^2') }, { face: T('x^{y}'), label: t.keys.power, run: ins('^') },
    { face: T('\\sqrt{x}'), label: t.keys.sqrt, run: ins('sqrt(') }, { face: T('\\sqrt[n]{x}'), label: t.keys.root, run: ins('root({x}, {n})') },
    { face: T('\\frac{a}{b}'), label: t.keys.fraction, run: ins('({a})/({b})') }, { face: T('|x|'), label: t.keys.abs, run: ins('abs(') },

    inverse ? { face: T('e^x'), label: 'e^x', run: ins('e^') } : { face: T('\\ln'), label: 'ln', run: ins('ln(') },
    inverse ? { face: T('10^x'), label: '10^x', run: ins('10^') } : { face: T('\\log'), label: t.keys.log, run: ins('log(') },
    { face: T('\\log_b'), label: t.keys.logb, run: ins('log({x}, {b})') },
    { face: T('n!'), label: t.keys.factorial, run: ins('!') }, { face: T('_nC_k'), label: t.keys.comb, run: ins('nCr({n}, {k})') }, { face: T('_nP_k'), label: t.keys.perm, run: ins('nPr({n}, {k})') },

    { face: T("f'(a)"), label: t.keys.derivative, run: ins('deriv({f}, x, {a})') }, { face: T('\\int'), label: t.keys.integral, run: ins('int({f}, x, {a}, {b})') },
    { face: T('\\sum'), label: t.keys.sum, run: ins('sum({f}, k, {a}, {b})') }, { face: T('\\lim'), label: t.keys.limit, run: ins('lim({f}, x, {a})') },
    { face: T('\\bmod'), label: t.keys.mod, run: ins(' mod ') }, { face: T('\\times10^{x}'), label: t.keys.sci, run: ins('E') },

    { face: T('x'), label: 'x', run: ins('x') }, { face: T('y'), label: 'y', run: ins('y') }, { face: T('='), label: '=', run: ins(' = ') },
    { face: T('<'), label: '<', run: ins(' < ') }, { face: T('\\theta'), label: 'θ', run: ins('θ') }, { face: T('{}^\\circ'), label: t.header.deg, run: ins('°') },
  ]
}

const nudge = (d: number) => () => {
  const { input, setInput } = useCalc.getState()
  setInput(input, Math.min(input.length, Math.max(0, (d < 0 ? selection.start : selection.end) + d)))
}

function numberKeys(t: Dict): Key[] {
  const go = () => {
    const el = document.getElementById('calc-input')
    // Route through the field so errors reveal themselves exactly as they do for Enter.
    el?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  }
  return [
    { face: 'AC', label: t.keys.clear, run: () => useCalc.getState().clear(), kind: 'fn' }, { face: '(', run: ins('('), kind: 'fn' }, { face: ')', run: ins(')'), kind: 'fn' },
    { face: <Delete size={20} />, label: t.keys.backspace, run: () => useCalc.getState().backspace(), kind: 'fn' }, { face: '÷', label: '÷', run: ins('/'), kind: 'op' },
    num('7'), num('8'), num('9'), { face: '%', label: t.keys.percent, run: ins('%'), kind: 'fn' }, { face: '×', run: ins('*'), kind: 'op' },
    num('4'), num('5'), num('6'), { face: <ArrowLeft size={18} />, label: t.keys.left, run: nudge(-1), kind: 'fn' }, { face: '−', run: ins('-'), kind: 'op' },
    num('1'), num('2'), num('3'), { face: <ArrowRight size={18} />, label: t.keys.right, run: nudge(1), kind: 'fn' }, { face: '+', run: ins('+'), kind: 'op' },
    num('0'), num('.'), { face: ',', run: ins(', '), kind: 'fn' }, { face: <span className="text-sm font-medium">Ans</span>, label: t.keys.ans, run: ins('Ans'), kind: 'fn' }, { face: '=', label: t.keys.enter, run: go, kind: 'go' },
  ]
}

const LETTERS = ['a', 'b', 'c', 'd', 'k', 'm', 'n', 'p', 'q', 'r', 's', 't', 'u', 'v', 'z', 'S', 'α', 'β', 'γ', 'δ', 'λ', 'μ', 'σ', 'φ', 'i', '_', '<', '>', '[', ']', ';', ',', '|', '∞', '!']

function Pad({ keys, cols, label, className = '' }: { keys: Key[]; cols: string; label: string; className?: string }) {
  return (
    // Maths keys keep their left-to-right order in Hebrew too, like a physical calculator.
    <div role="group" aria-label={label} dir="ltr" className={`grid gap-(--gap) ${cols} ${className}`}>
      {keys.map((k, i) => (
        <button
          key={i} type="button" className={`key ${k.kind ? `key-${k.kind}` : 'key-fn'} ${k.pressed ? '!border-accent !bg-accent-soft' : ''}`} aria-label={k.label ?? (typeof k.face === 'string' ? k.face : undefined)} title={k.label} aria-pressed={k.pressed} disabled={k.disabled}
          // Keep the caret in the source field while tapping keys.
          onPointerDown={(e) => { if (e.pointerType === 'mouse') e.preventDefault() }}
          onClick={() => { tick(k.kind === 'go' ? 0.7 : k.kind === 'op' ? 0.85 : 1); k.run() }}
        >{k.face}</button>
      ))}
    </div>
  )
}

function MemoryRow() {
  const t = useT()
  const memory = useCalc((s) => s.memory)
  const { line } = useLiveResult()
  const last = useCalc((s) => s.entries.length)
  const { setMemory, insert } = useCalc.getState()
  const v = valueOf(line)?.value
  const value = typeof v === 'number' ? v : null
  const add = (sign: number) => () => { if (value !== null) setMemory((memory ?? 0) + sign * value) }
  const keys: [string, string, () => void, boolean][] = [
    ['M+', t.keys.mplus, add(1), value === null], ['M−', t.keys.mminus, add(-1), value === null],
    ['MR', t.keys.mr, () => { if (memory !== null) insert(memory < 0 ? `(${memory})` : String(memory)) }, memory === null], ['MC', t.keys.mc, () => setMemory(null), memory === null],
  ]
  return (
    <div role="group" aria-label={t.calc.memory} dir="ltr" className="grid grid-cols-4 gap-(--gap)" data-entries={last}>
      {keys.map(([face, label, run, disabled]) => (
        <button key={face} type="button" className="btn btn-ghost btn-sm font-mono" aria-label={label} title={label} disabled={disabled} onPointerDown={(e) => { if (e.pointerType === 'mouse') e.preventDefault() }} onClick={() => { tick(); run() }}>{face}</button>
      ))}
    </div>
  )
}

export function Keypad({ narrow = false }: { narrow?: boolean }) {
  const t = useT()
  const keypad = useSettings((s) => s.keypad)
  const hand = useSettings((s) => s.hand)
  const wide = useMedia('(min-width: 640px)') && !narrow
  const [inverse, setInverse] = useState(false)
  const [tab, setTab] = useState<'numbers' | 'functions' | 'letters'>('numbers')
  const defs = useVars((s) => s.defs)

  const fns = functionKeys(t, inverse, setInverse)
  const nums = numberKeys(t)
  const letters: Key[] = [...defs.map((d) => d.name).filter((n) => !LETTERS.includes(n)), ...LETTERS].map((c) => ({ face: c, run: ins(c) }))

  if (keypad === 'minimal') return <div className="flex flex-col gap-(--gap)"><MemoryRow /><Pad keys={nums} cols="grid-cols-5" label={t.keys.numbers} /></div>
  if (wide) {
    return (
      <div className="flex flex-col gap-(--gap)">
        <MemoryRow />
        <div dir="ltr" className={`flex gap-3 ${hand === 'left' ? 'flex-row-reverse' : ''}`}>
          <Pad className="flex-[6]" keys={fns.map((k) => ({ ...k, kind: 'fn' }))} cols="grid-cols-6 [grid-auto-rows:1fr]" label={t.keys.functions} />
          <Pad className="flex-[5]" keys={nums} cols="grid-cols-5 [grid-auto-rows:1fr]" label={t.keys.numbers} />
        </div>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-(--gap)">
      <div className="flex items-center gap-2">
        <Segmented wide className="flex-1" size="sm" label={t.settings.keypad} value={tab} onChange={setTab} options={[{ value: 'numbers', label: '123' }, { value: 'functions', label: <span dir="ltr" className="font-serif italic">f(x)</span>, title: t.keys.functions }, { value: 'letters', label: 'abc', title: t.keys.letters }]} />
        <div className="w-44"><MemoryRow /></div>
      </div>
      {tab === 'numbers' && (
        <>
          <Pad keys={[fns[1], fns[2], fns[3], fns[7], fns[8], { ...fns[24], kind: 'fn' }]} cols="grid-cols-6" label={t.keys.functions} />
          <Pad keys={nums} cols="grid-cols-5" label={t.keys.numbers} />
        </>
      )}
      {tab === 'functions' && <Pad keys={fns} cols="grid-cols-6" label={t.keys.functions} />}
      {tab === 'letters' && <Pad keys={letters} cols="grid-cols-7" label={t.keys.letters} />}
    </div>
  )
}
