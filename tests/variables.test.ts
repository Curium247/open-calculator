import { describe, expect, it } from 'vitest'
import { checkName, dependents, resolveVariables } from '@/engine/variables'
import { val } from './helpers'

const make = (o: Record<string, string>) => resolveVariables(Object.entries(o).map(([name, expr]) => ({ name, expr })), 'DEG', false)

describe('variables', () => {
  it('resolves links in any order', () => {
    const { env } = make({ c: 'a + b', b: '2a + 1', a: '3' })
    expect(env.vars).toMatchObject({ a: 3, b: 7, c: 10 })
    expect(val('c^2', env)).toBe(100)
  })
  it('propagates a change to everything downstream', () => {
    expect(make({ a: '10', b: '2a + 1', c: 'a + b' }).env.vars).toMatchObject({ b: 21, c: 31 })
  })
  it('lists direct and indirect dependents', () => expect(dependents('a', make({ a: '1', b: 'a', c: 'b', d: '4' }).results).sort()).toEqual(['b', 'c']))
  it('names the whole loop and leaves the rest working', () => {
    const { env, results } = make({ a: 'b + 1', b: 'c', c: 'a', d: '5' })
    for (const n of ['a', 'b', 'c']) expect(results.get(n)!.error?.code).toBe('CIRCULAR')
    expect(results.get('a')!.error!.params.path.split(' → ')).toHaveLength(4)
    expect(env.vars.d).toBe(5)
  })
  it('catches a variable that reads itself', () => expect(make({ a: 'a + 1' }).results.get('a')!.error?.code).toBe('CIRCULAR'))
  it('marks anything reading a broken variable as broken', () => expect(make({ a: '1/0', b: 'a + 1' }).results.get('b')!.error).toBeTruthy())
  it('supports Greek and multi-letter names', () => expect(make({ 'α': '30', v0: '4', side: '2' }).env.vars).toMatchObject({ 'α': 30, v0: 4, side: 2 }))
  it.each([['a', null], ['v_0', null], ['θ', null], ['π', 'constant'], ['e', 'constant'], ['sin', 'function'], ['2a', 'format'], ['', 'format'], ['k', 'taken']])('name %j → %s', (n, want) => expect(checkName(n, ['k'])).toBe(want))
})
