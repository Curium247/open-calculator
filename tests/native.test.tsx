// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls = vi.hoisted(() => ({
  on: {} as Record<string, (e: never) => void>,
  minimize: vi.fn(), toggle: vi.fn(), write: vi.fn(), share: vi.fn(), style: vi.fn(),
  device: { saveFile: vi.fn(), setBackground: vi.fn() },
}))
vi.mock('@/lib/platform', () => ({ NATIVE: true, native: () => import('@/lib/native') }))
vi.mock('@capacitor/app', () => ({ App: { addListener: async (n: string, f: () => void) => { calls.on[n] = f }, minimizeApp: calls.minimize, toggleBackButtonHandler: calls.toggle } }))
vi.mock('@capacitor/core', () => ({ registerPlugin: () => calls.device, SystemBars: { setStyle: calls.style }, SystemBarsStyle: { Dark: 'DARK', Light: 'LIGHT' } }))
vi.mock('@capacitor/filesystem', () => ({ Directory: { Cache: 'CACHE' }, Encoding: { UTF8: 'utf8' }, Filesystem: { writeFile: calls.write } }))
vi.mock('@capacitor/share', () => ({ Share: { share: calls.share } }))

// jsdom has no layout: enough of a stand-in for the graph canvas to mount.
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })

const { App } = await import('@/App')
const { download, shareGraph } = await import('@/lib/actions')
const native = await import('@/lib/native')
const { encodeGraph } = await import('@/store/share')
const { useGraph } = await import('@/store/graph')
const { useSettings } = await import('@/store/settings')
const { useUi } = await import('@/store/ui')

const back = () => act(() => calls.on.backButton({} as never))
const follow = (url: string) => act(() => calls.on.appUrlOpen({ url } as never))
const sources = () => useGraph.getState().items.map((i) => i.src)

beforeEach(async () => {
  vi.clearAllMocks()
  calls.write.mockImplementation(async (o: { path: string }) => ({ uri: `file:///cache/${o.path}` }))
  calls.device.saveFile.mockResolvedValue({ saved: true })
  calls.share.mockResolvedValue({})
  act(() => { useSettings.getState().set({ lang: 'en', mode: 'standard', theme: 'light', onboarded: true }); useUi.setState({ panel: null, palette: false, shortcuts: false, toast: null }); useGraph.getState().replaceAll({ items: [], view: useGraph.getState().view }) })
  await native.start()
})

describe('the Android app', () => {
  it('closes layers one at a time with Back, then steps aside', () => {
    render(<App />)
    act(() => useUi.getState().open('settings'))
    act(() => useUi.getState().set({ palette: true }))
    back()
    expect(useUi.getState()).toMatchObject({ palette: false, panel: 'settings' })
    back()
    expect(useUi.getState().panel).toBeNull()
    expect(calls.minimize).not.toHaveBeenCalled()
    back()
    expect(calls.minimize).toHaveBeenCalledOnce()
  })
  it('closes the token editor with Back', () => {
    const { container } = render(<App />)
    act(() => useUi.getState().open(null))
    fireEvent.change(screen.getByLabelText(/expression/i, { selector: '#calc-input' }), { target: { value: '2x - 3 = 0' } })
    fireEvent.click(container.querySelector('.editable [data-s="5"][data-k]')!)
    expect(screen.getByRole('dialog', { name: 'Edit number' })).toBeTruthy()
    back()
    expect(screen.queryByRole('dialog', { name: 'Edit number' })).toBeNull()
    expect(calls.minimize).not.toHaveBeenCalled()
  })
  it('matches the system bars to the theme', async () => {
    render(<App />)
    act(() => useSettings.getState().set({ theme: 'obsidian' }))
    await vi.waitFor(() => expect(calls.style).toHaveBeenLastCalledWith({ style: 'DARK' }))
    act(() => useSettings.getState().set({ theme: 'notebook' }))
    await vi.waitFor(() => expect(calls.style).toHaveBeenLastCalledWith({ style: 'LIGHT' }))
  })
  it('opens links to the app, and ignores others', () => {
    act(() => { useGraph.getState().add('y = x^2') })
    const link = native.LINK + encodeGraph()
    act(() => useGraph.getState().clear())
    follow('opencalc://graph')
    expect(sources()).toEqual([])
    follow(link)
    expect(sources()).toEqual(['y = x^2'])
    expect(useSettings.getState().mode).toBe('graphing')
  })
  it('shares a link another copy of the app can open', async () => {
    act(() => { useGraph.getState().add('y = sin(x)') })
    shareGraph()
    await vi.waitFor(() => expect(calls.share).toHaveBeenCalled())
    const { text } = calls.share.mock.calls[0][0] as { text: string }
    act(() => useGraph.getState().clear())
    follow(text)
    expect(sources()).toEqual(['y = sin(x)'])
  })
  it('saves through the cache, so big files never cross between screens', async () => {
    expect(await download('graph.png', new Blob([new Uint8Array([1, 2, 3])]))).toBe(true)
    expect(calls.write.mock.calls[0][0]).toMatchObject({ path: expect.stringMatching(/^exports\/\d+\/graph\.png$/), data: 'AQID' })
    expect(calls.device.saveFile).toHaveBeenCalledWith({ uri: expect.stringMatching(/^file:\/\/\/cache\/exports\/\d+\/graph\.png$/), name: 'graph.png' })
    expect(useUi.getState().toast?.text).toBe('File saved')
  })
  it('stays quiet when a save is cancelled, and speaks up when it fails', async () => {
    calls.device.saveFile.mockResolvedValueOnce({ saved: false })
    expect(await download('a.csv', 'x')).toBe(false)
    expect(useUi.getState().toast).toBeNull()
    calls.device.saveFile.mockRejectedValueOnce(new Error('disk full'))
    expect(await download('a.csv', 'x')).toBe(false)
    expect(useUi.getState().toast?.text).toMatch(/did not work/)
  })
  it('treats a dismissed share sheet as a choice, not an error', async () => {
    calls.share.mockRejectedValueOnce(new Error('Share canceled'))
    await expect(native.shareText('x', 'y')).resolves.toBeUndefined()
    calls.share.mockRejectedValueOnce(new Error('no app'))
    await expect(native.shareText('x', 'y')).rejects.toThrow('no app')
  })
  it('shows a linked graph even when something covers the screen', () => {
    render(<App />)
    act(() => { useGraph.getState().add('y = x^3') })
    const link = native.LINK + encodeGraph()
    act(() => { useGraph.getState().clear(); useUi.getState().open('settings'); useUi.getState().set({ palette: true }) })
    follow(link)
    expect(sources()).toEqual(['y = x^3'])
    expect(useUi.getState()).toMatchObject({ panel: null, palette: false })
  })
  it('says so when a link is damaged, and keeps the graph', () => {
    act(() => { useGraph.getState().add('y = 7') })
    follow('opencalc://graph#g=abc%20')
    expect(sources()).toEqual(['y = 7'])
    expect(useUi.getState().toast?.text).toMatch(/damaged/)
  })
  it('opens one system screen at a time, so a double tap is not an error', async () => {
    let finish = () => {}
    calls.share.mockImplementation(() => new Promise<void>((done) => { finish = done }))
    const first = native.shareText('a', 'b')
    await native.shareText('a', 'b')
    expect(await download('a.csv', 'x')).toBe(false)
    expect(calls.share).toHaveBeenCalledOnce()
    expect(calls.device.saveFile).not.toHaveBeenCalled()
    expect(useUi.getState().toast).toBeNull()
    finish(); await first
    expect(await download('a.csv', 'x')).toBe(true)
  })
  it('keeps shared files apart, as another app may still be reading the last one', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    for (const at of [1000, 2000]) { vi.setSystemTime(at); await native.shareFile('graph.png', 'x', 't') }
    vi.useRealTimers()
    const [a, b] = calls.write.mock.calls.map((c) => (c[0] as { path: string }).path)
    expect(a).not.toBe(b)
  })
  it('gives files names Android can store', async () => {
    for (const name of ['../..\u0000/a:b?.json', `${'שלום '.repeat(80)}.json`, '...json', '😀'.repeat(200) + '.csv']) {
      await download(name, 'x')
      const { name: used } = calls.device.saveFile.mock.lastCall![0] as { name: string }
      // eslint-disable-next-line no-control-regex -- looking for control characters
      expect(used).not.toMatch(/[\\/:*?"<>|\u0000-\u001f]|^\.|\ufffd/)
      expect(new TextEncoder().encode(used).length).toBeLessThanOrEqual(255)
      expect(used).toMatch(/\.(json|csv)$/)
    }
    await download('עבודה 1.json', 'x')
    expect(calls.device.saveFile.mock.lastCall![0]).toMatchObject({ name: 'עבודה 1.json' })
  })
  it('reports a save that ended after Android closed the app', () => {
    const restored = (r: object) => act(() => calls.on.appRestoredResult(r as never))
    restored({ pluginId: 'Share', methodName: 'share', success: false })
    restored({ pluginId: 'Device', methodName: 'saveFile', success: true, data: { saved: false } })
    expect(useUi.getState().toast).toBeNull()
    restored({ pluginId: 'Device', methodName: 'saveFile', success: true, data: { saved: true } })
    expect(useUi.getState().toast?.text).toBe('File saved')
  })
  it('hands Android colours it can read', async () => {
    await native.paintBars(true, '#000')
    expect(calls.device.setBackground).toHaveBeenLastCalledWith({ color: '#000000' })
    await native.paintBars(true, '#0a1836')
    expect(calls.device.setBackground).toHaveBeenLastCalledWith({ color: '#0a1836' })
  })
  it('takes over the Back button only once it can answer', () => {
    expect(calls.toggle).toHaveBeenCalledWith({ enabled: true })
  })
})
