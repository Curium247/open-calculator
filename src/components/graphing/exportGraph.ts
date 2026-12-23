import { SvgPainter } from '@/engine/graph/paint'
import { drawScene } from '@/engine/graph/render'
import { download } from '@/lib/actions'
import { useGraph } from '@/store/graph'
import { currentEnv } from '@/store/variables'
import { buildScene, readPalette } from './scene'

/** Saves the current view without handles or hover marks. */
export function exportGraph(kind: 'png' | 'svg', transparent: boolean): Promise<void> {
  const { view, size } = useGraph.getState()
  const v = { ...view, w: size.w || 960, h: size.h || 640 }
  const { scene, shapes } = buildScene(currentEnv().env, v, readPalette(), false)
  scene.transparent = transparent
  scene.dots = scene.dots.filter((d) => d.shape !== 'handle')
  if (kind === 'svg') {
    const p = new SvgPainter(v.w, v.h)
    drawScene(p, scene, shapes)
    download('graph.svg', p.toString(), 'image/svg+xml')
    return Promise.resolve()
  }
  const scale = Math.max(2, window.devicePixelRatio || 1)
  const canvas = document.createElement('canvas')
  canvas.width = v.w * scale
  canvas.height = v.h * scale
  const g = canvas.getContext('2d')!
  g.scale(scale, scale)
  drawScene(g, scene, shapes)
  return new Promise((done) => canvas.toBlob((b) => { if (b) download('graph.png', b); done() }, 'image/png'))
}
