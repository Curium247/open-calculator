import { App } from '@capacitor/app'
import { registerPlugin, SystemBars, SystemBarsStyle } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { openLink, say } from './actions'
import { goBack } from './back'

/** Android only. Loaded on demand, so none of this reaches the website. */

interface DevicePlugin {
  /** Asks where to save, then copies a file from the app's cache there. */
  saveFile(o: { uri: string; name: string }): Promise<{ saved: boolean }>
  /** Colours the strip behind the system bars on phones whose WebView stops short of them. */
  setBackground(o: { color: string }): Promise<void>
}
const Device = registerPlugin<DevicePlugin>('Device')

export const LINK = 'opencalc://graph'

export async function start(): Promise<void> {
  await App.addListener('backButton', () => { if (!goBack()) void App.minimizeApp() })
  // Off until now (see capacitor.config.ts), so Back still leaves the app if this page never starts.
  await App.toggleBackButtonHandler({ enabled: true })
  // Also delivers the link that launched the app.
  await App.addListener('appUrlOpen', ({ url }) => openLink(url))
  // Android may close the app behind its file picker. The file is saved all the same, and this reports it.
  await App.addListener('appRestoredResult', (r) => {
    if (r.pluginId !== 'Device' || r.methodName !== 'saveFile') return
    if (!r.success) say((t) => t.common.failed)
    else if (r.data?.saved) say((t) => t.common.saved)
  })
}

export async function paintBars(dark: boolean, color: string): Promise<void> {
  // SystemBars resets the backdrop when it sets the icon style, so the colour goes second.
  await SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light })
  // The build shortens #000000 to #000, which Android does not read as a colour.
  await Device.setBackground({ color: color.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3') })
}

const base64 = (b: Blob): Promise<string> => new Promise((done, fail) => {
  const r = new FileReader()
  r.onload = () => done((r.result as string).replace(/^[^,]*,/, ''))
  r.onerror = () => fail(r.error ?? new Error('read failed'))
  r.readAsDataURL(b)
})

/** One system screen at a time: a second tap while the first is on its way does nothing. */
let busy = false
async function once<T>(run: () => Promise<T>, otherwise: T): Promise<T> {
  if (busy) return otherwise
  busy = true
  try { return await run() } finally { busy = false }
}

/** File contents travel through the cache: Android limits how much a call to another screen may carry. Each gets its own folder, as another app may still be reading the last one. */
async function stash(name: string, data: Blob | string): Promise<string> {
  const text = typeof data === 'string'
  const { uri } = await Filesystem.writeFile({ path: `exports/${Date.now()}/${name}`, directory: Directory.Cache, recursive: true, data: text ? data : await base64(data), ...(text ? { encoding: Encoding.UTF8 } : {}) })
  return uri
}

/** False when the person backs out. */
export const saveFile = (name: string, data: Blob | string): Promise<boolean> =>
  once(async () => (await Device.saveFile({ uri: await stash(name, data), name })).saved, false)

const share = (o: () => Promise<Parameters<typeof Share.share>[0]>): Promise<void> => once(async () => {
  const options = await o()
  try {
    await Share.share(options)
  } catch (e) {
    if (!/cancel/i.test(String((e as Error).message))) throw e
  }
}, undefined)
export const shareFile = (name: string, data: Blob | string, title: string): Promise<void> => share(async () => ({ files: [await stash(name, data)], dialogTitle: title }))
export const shareText = (text: string, title: string): Promise<void> => share(async () => ({ text, dialogTitle: title }))
