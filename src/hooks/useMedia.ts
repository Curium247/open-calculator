import { useSyncExternalStore } from 'react'
import { useSettings } from '@/store/settings'

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query)
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}
/** True when the window has this much width at the chosen interface scale: larger controls need more of it. */
export const useWidth = (px: number) => {
  const scale = useSettings((s) => s.uiScale)
  return useMedia(`(min-width: ${Math.round(px * Math.max(1, scale))}px)`)
}
export const useDesktop = () => useWidth(1024)
/** A phone on its side, or any window too short to stack the equation above the keys. */
export const useSideways = () => useMedia('(min-aspect-ratio: 5/4) and (min-width: 560px) and (max-width: 1023px) and (max-height: 640px), (min-aspect-ratio: 5/4) and (min-width: 560px) and (max-height: 520px)')
/** Room for the calculator and the graph at once. */
export const useSplittable = () => {
  const [wide, tall] = [useWidth(1100), useMedia('(min-height: 521px)')]
  return wide && tall
}
