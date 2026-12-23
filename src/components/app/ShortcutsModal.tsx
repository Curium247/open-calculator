import { X } from 'lucide-react'
import { useT } from '@/i18n'
import { useUi } from '@/store/ui'
import { Modal } from '../common/Modal'

const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl'
const ALT = MOD === '⌘' ? '⌥' : 'Alt'

export function ShortcutsModal() {
  const t = useT()
  const s = t.shortcuts
  const open = useUi((u) => u.shortcuts)
  if (!open) return null
  const close = () => useUi.getState().set({ shortcuts: false })
  const groups: [string, [string[], string][]][] = [
    [s.groups.calc, [[['Enter'], s.enter], [['↑'], s.history], [['↓'], s.history], [[ALT, 'D'], s.sd], [[ALT, 'P'], s.plot]].filter((_, i) => i !== 2) as [string[], string][]],
    [s.groups.graph, [[['←', '↑', '→', '↓'], s.pan], [['+', '−'], s.zoom], [['0'], s.home]]],
    [s.groups.app, [[[ALT, 'G'], s.mode], [[ALT, 'S'], s.split], [[MOD, 'K'], s.palette], [[ALT, 'L'], s.formulas], [[MOD, 'Z'], s.undo], [[MOD, 'Y'], s.redo], [['Esc'], s.esc], [['?'], s.help]]],
  ]
  return (
    <Modal label={s.title} onClose={close} className="max-w-3xl">
      <div className="flex max-h-[inherit] flex-col">
        <header className="flex items-center justify-between border-b border-line py-2 ps-5 pe-2"><h2 className="font-semibold">{s.title}</h2><button type="button" className="btn btn-ghost btn-icon" aria-label={t.common.close} onClick={close}><X size={18} /></button></header>
        <div className="grid gap-x-8 gap-y-6 overflow-y-auto p-5 md:grid-cols-2">
          <div className="flex flex-col gap-5">
            {groups.map(([title, rows]) => (
              <section key={title}><h3 className="mb-1 text-sm font-semibold">{title}</h3>
                <dl>{rows.map(([keys, label]) => <div key={label} className="flex items-center justify-between gap-4 border-b border-line py-1.5 text-sm last:border-0"><dt className="text-ink-2">{label}</dt><dd dir="ltr" className="flex shrink-0 gap-1">{keys.map((k) => <kbd key={k} className="grid min-w-6 place-items-center rounded-[5px] border border-b-2 border-line bg-sunken px-1.5 font-mono text-xs leading-5">{k}</kbd>)}</dd></div>)}</dl>
              </section>
            ))}
          </div>
          <section><h3 className="mb-1 text-sm font-semibold">{s.syntax}</h3>
            <dl>{s.syntaxRows.map(([code, label]) => <div key={code} className="flex items-center justify-between gap-4 border-b border-line py-1.5 text-sm last:border-0"><dt><code dir="ltr" className="font-mono text-accent">{code}</code></dt><dd className="text-end text-ink-2">{label}</dd></div>)}</dl>
          </section>
        </div>
      </div>
    </Modal>
  )
}
