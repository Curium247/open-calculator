import { useSettings } from '@/store/settings'

let ctx: AudioContext | null = null
/** A soft key tick, synthesised so there is no audio file to load. Off unless enabled in settings. */
export function tick(pitch = 1): void {
  if (!useSettings.getState().sound) return
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(1500 * pitch, t)
    osc.frequency.exponentialRampToValueAtTime(420 * pitch, t + 0.025)
    gain.gain.setValueAtTime(0.06, t)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045)
    osc.connect(gain).connect(ctx.destination)
    osc.start(t)
    osc.stop(t + 0.05)
  } catch { /* audio is a nicety */ }
}
