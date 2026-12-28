import { MathUtils } from 'three'

// Portrait screens get their own shots and layout. Same media query as in index.css.
export const portrait = window.matchMedia('(max-aspect-ratio: 4/5)')

export const FOV = 30
export const TAN = Math.tan(MathUtils.degToRad(FOV / 2))

/**
 * The ledge he holds at the start, in metres. "top" and "depth" match his gripping hand in the "Peek" clip,
 * so change them only together with the model. "visible" is how much of the ledge shows above the screen edge.
 */
export const LEDGE = { top: 1.1275, depth: 0.29, visible: 0.045 }

/** Finds the point at a given depth that is seen at a place on the screen (0 to 1, from the top left). */
export function placeOnScreen(target, x, y, z, camera) {
  target.set(x * 2 - 1, 1 - y * 2, 0.5).unproject(camera).sub(camera.position)
  return target.multiplyScalar((z - camera.position.z) / target.z).add(camera.position)
}

/** The other way round: where on the screen a point is seen. Changes the point. */
export function findOnScreen(point, camera, result) {
  point.project(camera)
  result.x = (point.x + 1) / 2
  result.y = (1 - point.y) / 2
  return result
}
