import { CanvasTexture } from 'three'

export function newLogo() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const texture = new CanvasTexture(canvas)
  texture.anisotropy = 4
  return texture
}

/**
 * Draws the outline of a simple-icons logo. Path2D stays sharp and works in every browser.
 * "paint" gets the canvas, in units of the logo (0 to 24), and the outline.
 */
export async function drawLogo(texture, url, paint = (context, outline) => context.fill(outline)) {
  const svg = await (await fetch(url)).text()
  const shape = svg.match(/ d=["']([^"']+)["']/)?.[1] // the build may swap the quotes
  if (!shape) return
  const { image } = texture
  const context = image.getContext('2d')
  // A little margin keeps the edges smooth
  context.setTransform(image.width / 26, 0, 0, image.height / 26, image.width / 26, image.height / 26)
  paint(context, new Path2D(shape))
  texture.needsUpdate = true
}
