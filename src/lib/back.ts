import { useEffect, useEffectEvent } from 'react'

const layers: (() => void)[] = []

/** Lets Android's Back button close this layer while it is open. The newest layer closes first. */
export function useBack(active: boolean, close: () => void): void {
  const run = useEffectEvent(close)
  useEffect(() => {
    if (!active) return
    const layer = () => run()
    layers.push(layer)
    return () => { layers.splice(layers.indexOf(layer), 1) }
  }, [active])
}

/** Closes the top layer. False means nothing was open, so the app itself should step aside. */
export function goBack(): boolean {
  const top = layers.at(-1)
  top?.()
  return !!top
}

/** Closes everything that is open, newest first. */
export function closeAll(): void {
  for (const close of [...layers].reverse()) close()
}
