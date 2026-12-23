/** Space taken by the status bar, navigation bar and camera cutout, in CSS pixels. */
export function insets(): { top: number; bottom: number } {
  const s = getComputedStyle(document.documentElement)
  const px = (name: string) => parseFloat(s.getPropertyValue(name)) || 0
  return { top: px('--safe-top'), bottom: px('--safe-bottom') }
}
