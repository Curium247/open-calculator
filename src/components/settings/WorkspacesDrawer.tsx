import { Copy, Download, FolderInput, Plus, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { fmt, useT } from '@/i18n'
import { download } from '@/lib/actions'
import { useBack } from '@/lib/back'
import { NATIVE } from '@/lib/platform'
import { useCalc } from '@/store/calculator'
import { useGraph } from '@/store/graph'
import { useUi } from '@/store/ui'
import { exportJson, useWorkspaces } from '@/store/workspaces'
import { Drawer } from '../common/Drawer'

export function WorkspacesDrawer() {
  const t = useT()
  const open = useUi((s) => s.panel === 'workspaces')
  const { list, current, create, switchTo, rename, remove, importJson } = useWorkspaces()
  const lines = useCalc((s) => s.entries.length)
  const plots = useGraph((s) => s.items.length)
  const file = useRef<HTMLInputElement>(null)
  const [asking, setAsking] = useState<string | null>(null)
  const notify = useUi((s) => s.notify)
  useBack(open && asking !== null, () => setAsking(null))
  const nameOf = (n: string) => n || t.work.untitled
  return (
    <Drawer open={open} title={t.work.title} onClose={() => useUi.getState().open(null)}>
      <p className="mb-4 text-sm leading-relaxed text-ink-2">{t.work.note}</p>
      <ul className="mb-4 flex flex-col gap-2">
        {list.map((w) => {
          const on = w.id === current
          return (
            <li key={w.id} className={`rounded-ctl border p-3 ${on ? 'border-accent bg-accent-soft/50' : 'border-line'}`}>
              <div className="flex items-center gap-2">
                <input className="min-h-9 min-w-0 flex-1 rounded-ctl bg-transparent px-1.5 font-medium hover:bg-sunken focus:bg-surface" value={w.name} placeholder={t.work.untitled} aria-label={t.work.name} onChange={(e) => rename(w.id, e.target.value)} />
                {on ? <span className="text-xs font-medium text-accent">{t.work.current}</span> : <button type="button" className="btn btn-sm" onClick={() => switchTo(w.id)}>{t.work.open}</button>}
              </div>
              <div className="flex items-center gap-1 ps-1.5 text-xs text-ink-2">
                <span className="me-auto">{fmt(t.work.items, { h: on ? lines : w.data.calc.entries.length, g: on ? plots : w.data.graph.items.length })}</span>
                <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={t.work.export} title={t.work.export} onClick={() => void download(`${nameOf(w.name)}.json`, exportJson(w), 'application/json')}><Download size={15} /></button>
                {list.length > 1 && <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={t.common.remove} title={t.common.remove} onClick={() => setAsking(w.id)}><Trash2 size={15} /></button>}
              </div>
              {asking === w.id && (
                <div role="alertdialog" aria-label={fmt(t.work.confirm, { name: nameOf(w.name) })} className="mt-2 flex flex-wrap items-center gap-2 border-t border-line pt-2 text-sm">
                  <span className="me-auto">{fmt(t.work.confirm, { name: nameOf(w.name) })}</span>
                  <button type="button" className="btn btn-sm" autoFocus onClick={() => setAsking(null)}>{t.common.cancel}</button>
                  <button type="button" className="btn btn-sm !border-danger !text-danger" onClick={() => { remove(w.id); setAsking(null) }}>{t.common.remove}</button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <div className="flex flex-col gap-2">
        <button type="button" className="btn btn-primary" onClick={() => create('', false)}><Plus size={16} aria-hidden /> {t.work.create}</button>
        <button type="button" className="btn" onClick={() => create(`${nameOf(list.find((w) => w.id === current)?.name ?? '')} 2`, true)}><Copy size={15} aria-hidden /> {t.work.copy}</button>
        <button type="button" className="btn" onClick={() => file.current?.click()}><FolderInput size={15} aria-hidden /> {t.work.import}</button>
        {/* Android's picker greys out files whose type it does not know, and .json files often arrive that way. */}
        <input ref={file} type="file" accept={NATIVE ? undefined : '.json,application/json'} hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) notify(f.size < 5e6 && importJson(await f.text()) ? t.work.imported : t.work.bad) }} />
      </div>
    </Drawer>
  )
}
