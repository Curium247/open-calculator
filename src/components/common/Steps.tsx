import type { Step } from '@/engine/steps'
import { stepText, useT } from '@/i18n'
import { Tex } from './Tex'

export function Steps({ steps }: { steps: Step[] }) {
  const t = useT()
  return (
    <ol className="flex flex-col">
      {steps.map((s, i) => (
        <li key={i} className="relative border-s-2 border-line pb-4 ps-4 last:border-transparent last:pb-0">
          <span aria-hidden className={`absolute -start-[5px] top-1.5 size-2 rounded-full ${i === steps.length - 1 ? 'bg-accent' : 'bg-line-2'}`} />
          <p className="text-sm leading-relaxed text-ink-2">{stepText(s, t)}</p>
          {s.latex && <div className="overflow-x-auto overflow-y-hidden px-0.5 py-1.5" dir="ltr"><Tex display>{s.latex}</Tex></div>}
        </li>
      ))}
    </ol>
  )
}
