import { useT } from '@/i18n'
import { useUi, type ToolTab } from '@/store/ui'
import { Drawer } from '../common/Drawer'
import { ComplexTool } from './ComplexTool'
import { MatrixTool } from './MatrixTool'
import { SolverTool } from './SolverTool'
import { UnitsTool } from './UnitsTool'

const TABS: ToolTab[] = ['solver', 'matrix', 'complex', 'units']
export function ToolsDrawer() {
  const t = useT()
  const open = useUi((s) => s.panel === 'tools')
  const tab = useUi((s) => s.toolTab)
  const { openTool } = useUi.getState()
  return (
    <Drawer
      wide open={open} title={t.tools.title} onClose={() => useUi.getState().open(null)}
      header={<div className="flex gap-1.5 overflow-x-auto border-b border-line px-4 py-2.5" role="tablist" aria-label={t.tools.title}>{TABS.map((k) => <button key={k} type="button" role="tab" className="chip" aria-selected={tab === k} onClick={() => openTool(k)}>{t.tools[k]}</button>)}</div>}
    >
      {tab === 'solver' ? <SolverTool /> : tab === 'matrix' ? <MatrixTool /> : tab === 'complex' ? <ComplexTool /> : <UnitsTool />}
    </Drawer>
  )
}
