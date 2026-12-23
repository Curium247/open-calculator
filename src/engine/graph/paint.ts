/** The slice of CanvasRenderingContext2D the renderer uses, so SVG export can share the drawing code. */
export interface Painter {
  strokeStyle: string | CanvasGradient | CanvasPattern
  fillStyle: string | CanvasGradient | CanvasPattern
  lineWidth: number
  globalAlpha: number
  font: string
  textAlign: CanvasTextAlign
  textBaseline: CanvasTextBaseline
  direction: CanvasDirection
  lineJoin: CanvasLineJoin
  lineCap: CanvasLineCap
  beginPath(): void
  moveTo(x: number, y: number): void
  lineTo(x: number, y: number): void
  closePath(): void
  arc(x: number, y: number, r: number, a: number, b: number): void
  rect(x: number, y: number, w: number, h: number): void
  stroke(): void
  fill(): void
  fillRect(x: number, y: number, w: number, h: number): void
  fillText(s: string, x: number, y: number): void
  strokeText(s: string, x: number, y: number): void
  setLineDash(d: number[]): void
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const n = (v: number) => String(Math.round(v * 100) / 100)

/** Records drawing calls as SVG elements. */
export class SvgPainter implements Painter {
  strokeStyle: Painter['strokeStyle'] = '#000'
  fillStyle: Painter['fillStyle'] = '#000'
  lineWidth = 1
  globalAlpha = 1
  font = '12px sans-serif'
  textAlign: CanvasTextAlign = 'left'
  textBaseline: CanvasTextBaseline = 'alphabetic'
  direction: CanvasDirection = 'ltr'
  lineJoin: CanvasLineJoin = 'round'
  lineCap: CanvasLineCap = 'round'
  private d: string[] = []
  private dash: number[] = []
  private out: string[] = []

  constructor(readonly w: number, readonly h: number) {}
  beginPath() { this.d = [] }
  moveTo(x: number, y: number) { this.d.push(`M${n(x)} ${n(y)}`) }
  lineTo(x: number, y: number) { this.d.push(`L${n(x)} ${n(y)}`) }
  closePath() { this.d.push('Z') }
  arc(x: number, y: number, r: number) { this.d.push(`M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0`) }
  rect(x: number, y: number, w: number, h: number) { this.d.push(`M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`) }
  setLineDash(d: number[]) { this.dash = d }
  private alpha(kind: 'stroke' | 'fill') { return this.globalAlpha < 1 ? ` ${kind}-opacity="${n(this.globalAlpha)}"` : '' }
  stroke() {
    if (!this.d.length) return
    const dash = this.dash.length ? ` stroke-dasharray="${this.dash.join(' ')}"` : ''
    this.out.push(`<path d="${this.d.join('')}" fill="none" stroke="${esc(String(this.strokeStyle))}" stroke-width="${n(this.lineWidth)}" stroke-linejoin="${this.lineJoin}" stroke-linecap="${this.lineCap}"${dash}${this.alpha('stroke')}/>`)
  }
  fill() { if (this.d.length) this.out.push(`<path d="${this.d.join('')}" fill="${esc(String(this.fillStyle))}"${this.alpha('fill')}/>`) }
  fillRect(x: number, y: number, w: number, h: number) { this.out.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${esc(String(this.fillStyle))}"${this.alpha('fill')}/>`) }
  private text(s: string, x: number, y: number, paint: string) {
    const size = Number(/([\d.]+)px/.exec(this.font)?.[1] ?? 12)
    const anchor = { left: 'start', start: 'start', right: 'end', end: 'end', center: 'middle' }[this.textAlign]
    // Baselines are resolved here because SVG viewers disagree on dominant-baseline.
    const dy = { top: 0.78, hanging: 0.78, middle: 0.34, alphabetic: 0, ideographic: -0.1, bottom: -0.2 }[this.textBaseline] * size
    this.out.push(`<text x="${n(x)}" y="${n(y + dy)}" font-size="${size}" font-family="IBM Plex Mono, monospace" text-anchor="${anchor}" direction="${this.direction}" ${paint}>${esc(s)}</text>`)
  }
  fillText(s: string, x: number, y: number) { this.text(s, x, y, `fill="${esc(String(this.fillStyle))}"`) }
  strokeText(s: string, x: number, y: number) { this.text(s, x, y, `fill="none" stroke="${esc(String(this.strokeStyle))}" stroke-width="${n(this.lineWidth)}" stroke-linejoin="round"`) }
  toString() {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}"><clipPath id="v"><path d="M0 0h${this.w}v${this.h}H0Z"/></clipPath><g clip-path="url(#v)">${this.out.join('')}</g></svg>`
  }
}
