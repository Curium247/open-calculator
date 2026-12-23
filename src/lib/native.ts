import { App } from '@capacitor/app'
import { registerPlugin, SystemBars, SystemBarsStyle } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { openSharedGraph } from './actions'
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
  // Also delivers the link that launched the app.
  await App.addListener('appUrlOpen', ({ url }) => { openSharedGraph(url) })
}

export async function paintBars(dark: boolean, color: string): Promise<void> {
  // SystemBars resets the backdrop when it sets the icon style, so the colour goes second.
  await SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light })
  await Device.setBackground({ color })
}

const base64 = (b: Blob): Promise<string> => new Promise((done, fail) => {
  const r = new FileReader()
  r.onload = () => done((r.result as string).replace(/^[^,]*,/, ''))
  r.onerror = () => fail(r.error ?? new Error('read failed'))
  r.readAsDataURL(b)
})

/** File contents travel through the cache: Android limits how much a call to another screen may carry. */
async function stash(name: string, data: Blob | string): Promise<string> {
  const text = typeof data === 'string'
  const { uri } = await Filesystem.writeFile({ path: `exports/${name}`, directory: Directory.Cache, recursive: true, data: text ? data : await base64(data), ...(text ? { encoding: Encoding.UTF8 } : {}) })
  return uri
}

/** False when the person backs out. */
export async function saveFile(name: string, data: Blob | string): Promise<boolean> {
  return (await Device.saveFile({ uri: await stash(name, data), name })).saved
}

async function share(o: Parameters<typeof Share.share>[0]): Promise<void> {
  try {
    await Share.share(o)
  } catch (e) {
    if (!/cancel/i.test(String((e as Error).message))) throw e
  }
}
export const shareFile = async (name: string, data: Blob | string, title: string): Promise<void> => share({ files: [await stash(name, data)], dialogTitle: title })
export const shareText = (text: string, title: string): Promise<void> => share({ text, dialogTitle: title })
