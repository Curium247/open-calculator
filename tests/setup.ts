import { afterEach } from 'vitest'

// Component tests opt into jsdom, which has no matchMedia, dialogs or scrolling.
if (typeof window !== 'undefined') {
  window.matchMedia = ((query: string) => ({ matches: /min-width: (?:1024|768)px/.test(query), media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
  Element.prototype.scrollIntoView ??= () => {}
  Element.prototype.setPointerCapture ??= () => {}
  const { cleanup } = await import('@testing-library/react')
  afterEach(cleanup)
}
