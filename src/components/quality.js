// How many pixels the scene is drawn with. "share" is 1 for the sharpest picture and smaller on slow devices.

// Smooth edges take two thirds of the time on a computer with a very sharp screen, where the pixels are too small to see
// anyway. Phones do it almost for free.
export const needsSmoothing = window.devicePixelRatio < 2 || window.matchMedia('(pointer: coarse)').matches

const MAX_RATIO = 2 // pixels per CSS pixel. More is not visible
const MAX_PIXELS = needsSmoothing ? 4.2e6 : 6e6 // for the whole picture
export const MIN_SHARE = 0.45

const BUDGET = 10 // milliseconds for one frame. 60 frames per second leave 16.7, and the page and the text on top need some of it
const HEAVIEST = 1.35 // the road with its lamps, compared with the hero

export function pixelRatio({ width, height }, share) {
  return share * Math.min(window.devicePixelRatio, MAX_RATIO, Math.sqrt(MAX_PIXELS / (width * height)))
}

const LONGEST = 160 // milliseconds for the measurement. The graphics chip needs a moment to wake up
const ENOUGH = 10 // frames
const pixel = new Uint8Array(4)

/** Draws the picture that is on the screen a few times and works out how sharp it can be on this device. */
export function measureShare(gl, scene, camera) {
  const context = gl.getContext()
  const start = performance.now()
  let script = Infinity // time to give the orders
  let pixels = Infinity // time to carry them out
  for (let i = 0; i < ENOUGH && (i < 2 || performance.now() - start < LONGEST); i++) {
    const before = performance.now()
    gl.render(scene, camera)
    const ordered = performance.now()
    context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel) // waits until the picture is finished
    script = Math.min(script, ordered - before)
    pixels = Math.min(pixels, performance.now() - ordered)
  }
  const share = Math.sqrt(Math.max(BUDGET - script, BUDGET / 2) / (Math.max(pixels, 0.1) * HEAVIEST))
  return share > 0.92 ? 1 : Math.max(share, MIN_SHARE)
}
