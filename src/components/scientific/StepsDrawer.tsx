import { hintSteps } from '@/engine/calc'
import { toLatex } from '@/engine/latex'
import { parse } from '@/engine/parser'
import { useT } from '@/i18n'
import { useCalc, useHistoryResults, useLiveResult } from '@/store/calculator'
import { useUi } from '@/store/ui'
import { Drawer } from '../common/Drawer'
import { Steps } from '../common/Steps'
import { Tex } from '../common/Tex'

const TRY = ['x^2 - 5x + 6 = 0', 'x^2 - 4 > 0', 'deriv(x^3 * sin(x), x, 1)', 'int(3x^2 - 1, x, 0, 2)']

export function StepsDrawer() {
  const t = useT()
  const open = useUi((s) => s.panel === 'steps')
  return <Drawer open={open} title={t.steps_.title} onClose={() => useUi.getState().open(null)}><Body /></Drawer>
}
function Body() {
  const t = useT()
  const id = useUi((s) => s.stepsFor)
  const live = useLiveResult()
  const history = useHistoryResults()
  const line = id === 'live' ? live.line : (history.get(id) ?? live.line)
  const steps = line.outcome.kind === 'error' ? [] : hintSteps(line, live.env)
  if (!steps.length || !line.node) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm leading-relaxed text-ink-2">{t.steps_.empty}</p>
        {TRY.map((s) => <button key={s} type="button" className="btn h-auto justify-start py-3" onClick={() => { useCalc.getState().setInput(s); useUi.getState().openSteps('live') }}><Tex>{toLatex(parse(s).node!)}</Tex></button>)}
      </div>
    )
  }
  return (
    <>
      <div className="sheet mb-5 overflow-x-auto overflow-y-hidden rounded-ctl border border-line p-3.5 text-lg" dir="ltr"><Tex display>{toLatex(line.node)}</Tex></div>
      <Steps steps={steps} />
    </>
  )
}
