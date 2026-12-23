import { SvgPainter } from '@/engine/graph/paint'
import { drawScene } from '@/engine/graph/render'
import { download, onDevice } from '@/lib/actions'
import { useGraph } from '@/store/graph'
import { currentEnv } from '@/store/variables'
import { buildScene, readPalette } from './scene'

/** Saves the current view without handles or hover marks. Resolves to false if nothing was saved. */
export async function exportGraph(kind: 'png' | 'svg', transparent: boolean): Promise<boolean> {
  const file = await render(kind, transparent)
  return file ? download(`graph.${kind}`, file, 'image/svg+xml') : false
}

/** Android only: hands a picture of the graph to another app. */
export async function shareImage(transparent: boolean, title: string): Promise<void> {
  const file = await render('png', transparent)
  if (file) await onDevice(async (n) => { await n.shareFile('graph.png', file, title); return true })
}

function render(kind: 'png' | 'svg', transparent: boolean): Promise<Blob | string | null> {
  const { view, size } = useGraph.getState()
  const v = { ...view, w: size.w || 960, h: size.h || 640 }
  const { scene, shapes } = buildScene(currentEnv().env, v, readPalette(), false)
  scene.transparent = transparent
  scene.dots = scene.dots.filter((d) => d.shape !== 'handle')
  if (kind === 'svg') {
    const p = new SvgPainter(v.w, v.h)
    drawScene(p, scene, shapes)
    return Promise.resolve(p.toString())
  }
  const scale = Math.max(2, window.devicePixelRatio || 1)
  const canvas = document.createElement('canvas')
  canvas.width = v.w * scale
  canvas.height = v.h * scale
  const g = canvas.getContext('2d')!
  g.scale(scale, scale)
  drawScene(g, scene, shapes)
  return new Promise((done) => canvas.toBlob(done, 'image/png'))
}
