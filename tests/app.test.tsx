// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '@/App'
import { useCalc } from '@/store/calculator'
import { useSettings } from '@/store/settings'
import { useUi } from '@/store/ui'
import { useVars } from '@/store/variables'

const input = () => useCalc.getState().input
const set = (s: string) => act(() => useCalc.getState().setInput(s))
const token = (c: HTMLElement, start: number) => c.querySelector<HTMLElement>(`.editable [data-s="${start}"][data-k]`)!

beforeEach(() => {
  act(() => {
    useCalc.getState().replaceAll({ input: '', entries: [], memory: null }); useVars.setState({ defs: [], playing: [] })
    useSettings.getState().set({ lang: 'en', mode: 'standard', angle: 'DEG', onboarded: true, theme: 'light' }); useUi.setState({ panel: null, palette: false, shortcuts: false })
  })
})

describe('the app', () => {
  it('evaluates from the keypad', () => {
    render(<App />)
    for (const k of ['7', '×', '6', '=']) fireEvent.click(screen.getAllByRole('button', { name: k === '×' ? /^(×|multiply|times)$/i : k === '=' ? /^(=|evaluate|equals)$/i : k })[0])
    expect(useCalc.getState().entries.map((e) => e.src)).toEqual(['7*6'])
  })
  it('edits a number inside the rendered equation', () => {
    const { container } = render(<App />)
    set('2x - 3 = 0')
    fireEvent.click(token(container, 5))
    const box = within(screen.getByRole('dialog', { name: 'Edit number' })).getByRole('textbox')
    fireEvent.keyDown(box, { key: 'ArrowUp' })
    expect(input()).toBe('2x - 2 = 0')
    fireEvent.change(box, { target: { value: '5' } })
    expect(input()).toBe('2x + 5 = 0')
    expect(document.activeElement).toBe(box)
  })
  it('swaps an operator', () => {
    const { container } = render(<App />)
    set('8 + 2')
    fireEvent.click(token(container, 2))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Change operator' })).getByText('×'))
    expect(input().replace(/\s/g, '')).toBe('8*2')
  })
  it('turns an unknown into a value from its token', () => {
    const { container } = render(<App />)
    set('k + 1')
    fireEvent.click(token(container, 0))
    const box = screen.getAllByRole('dialog').flatMap((d) => within(d).queryAllByRole('textbox'))[0]
    fireEvent.change(box, { target: { value: '4' } }); fireEvent.submit(box)
    expect(useVars.getState().defs).toEqual([expect.objectContaining({ name: 'k', expr: '4' })])
  })
  it('explains an error and fixes it', () => {
    render(<App />)
    set('3 + 4)')
    fireEvent.click(screen.getByText(/Why did I get this/))
    fireEvent.click(screen.getAllByRole('button').find((b) => /Remove/.test(b.textContent ?? ''))!)
    expect(input().trim()).toBe('3 + 4')
  })
  it('switches to Hebrew, right to left, with maths left to right', () => {
    const { container } = render(<App />)
    set('1/2 + 3')
    act(() => useSettings.getState().set({ lang: 'he' }))
    expect(document.documentElement.dir).toBe('rtl'); expect(document.documentElement.lang).toBe('he')
    expect(screen.getByText('היסטוריה')).toBeTruthy()
    for (const m of container.querySelectorAll('.katex')) expect(m.closest('[dir]')!.getAttribute('dir')).toBe('ltr')
  })
  it('opens the palette and finds a theme', () => {
    render(<App />)
    fireEvent.keyDown(window, { key: 'k', code: 'KeyK', ctrlKey: true })
    const box = screen.getByRole('combobox')
    fireEvent.change(box, { target: { value: 'nord' } }); fireEvent.keyDown(box, { key: 'Enter' })
    expect(useSettings.getState().theme).toBe('nord')
  })
  it.each(['formulas', 'tools', 'settings', 'workspaces', 'steps'] as const)('opens %s in both languages without complaints', (p) => {
    const err = vi.spyOn(console, 'error')
    for (const lang of ['en', 'he'] as const) { act(() => { useSettings.getState().set({ lang }); useUi.setState({ panel: p }) }); const r = render(<App />); expect(screen.getAllByRole('dialog').length).toBeGreaterThan(0); r.unmount() }
    expect(err).not.toHaveBeenCalled()
  })
})
