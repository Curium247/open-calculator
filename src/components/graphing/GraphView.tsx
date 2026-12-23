import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useT } from '@/i18n'
import { useGraph } from '@/store/graph'
import { ExpressionList, useFocusGraphInput } from './ExpressionList'
import { GraphCanvas } from './GraphCanvas'
import { StatsPanel } from './StatsPanel'
import { TablePanel } from './TablePanel'

type Tab = 'expressions' | 'table' | 'stats'

/** `stacked` puts the plot above the list, for phones and the split view. */
export function GraphView({ stacked = false, active = true }: { stacked?: boolean; active?: boolean }) {
  const t = useT()
  const statsOn = useGraph((s) => s.stats.mode !== 'off')
  const any = useGraph((s) => s.items.length > 0)
  const [tab, setTab] = useState<Tab>(statsOn ? 'stats' : 'expressions')
  useFocusGraphInput(active && !stacked)
  const tabs: Tab[] = ['expressions', 'table', 'stats']

  return (
    <div className={`flex h-full min-h-0 gap-3 ${stacked ? 'flex-col' : ''}`}>
      <section className={`card flex min-h-0 flex-col overflow-hidden ${stacked ? 'order-2 basis-[46%]' : 'w-[23rem] shrink-0'}`} aria-label={t.graph.expressions}>
        <div className="flex items-center border-b border-line px-2">
          <div role="tablist" aria-label={t.mode.graphing} className="flex flex-1">
            {tabs.map((k) => (
              <button
                key={k} id={`tab-${k}`} type="button" role="tab" aria-selected={tab === k} aria-controls="graph-panel" tabIndex={tab === k ? 0 : -1}
                className={`-mb-px min-h-11 border-b-2 px-3 text-sm font-medium transition-colors ${tab === k ? 'border-accent text-accent' : 'border-transparent text-ink-2 hover:text-ink'}`}
                onClick={() => setTab(k)}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
                  const dir = (e.key === 'ArrowRight' ? 1 : -1) * (document.documentElement.dir === 'rtl' ? -1 : 1)
                  const next = tabs[(tabs.indexOf(k) + dir + tabs.length) % tabs.length]
                  setTab(next)
                  document.getElementById(`tab-${next}`)?.focus()
                }}
              >{t.graph[k]}</button>
            ))}
          </div>
          {any && tab === 'expressions' && <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={t.graph.clear} title={t.graph.clear} onClick={() => useGraph.getState().clear()}><Trash2 size={15} /></button>}
        </div>
        <div id="graph-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {tab === 'expressions' ? <ExpressionList /> : tab === 'table' ? <TablePanel /> : <StatsPanel />}
        </div>
      </section>
      <GraphCanvas className={`card min-h-0 min-w-0 flex-1 shadow-card ${stacked ? 'order-1' : ''}`} />
    </div>
  )
}
