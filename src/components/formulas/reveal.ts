import { useUi } from '@/store/ui'

/** On a phone the drawer covers everything, so what a button in it just did would stay out of sight. */
export function reveal(): void {
  if (!window.matchMedia('(min-width: 640px)').matches) useUi.getState().open(null)
}
