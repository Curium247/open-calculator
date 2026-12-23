import { evaluateLine } from '@/engine/calc'
import { emptyEnv, type Env } from '@/engine/evaluate'
import { toPlain } from '@/engine/exact'

export const deg = emptyEnv({ angle: 'DEG' })
export const rad = emptyEnv({ angle: 'RAD' })
export const grad = emptyEnv({ angle: 'GRAD' })
export const run = (src: string, env: Env = deg) => evaluateLine(src, env)
export function val(src: string, env: Env = deg): number {
  const o = run(src, env).outcome
  if (o.kind !== 'value' || typeof o.value !== 'number') throw new Error(`${src} gave ${o.kind}`)
  return o.value
}
export function exact(src: string, env: Env = deg): string | null {
  const o = run(src, env).outcome
  if (o.kind !== 'value') throw new Error(`${src} gave ${o.kind}`)
  return o.exact && toPlain(o.exact)
}
export const codes = (src: string, env: Env = deg): string[] => run(src, env).diagnostics.map((d) => d.code)
