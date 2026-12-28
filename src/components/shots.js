import { MathUtils } from 'three'
import { LEDGE, TAN, portrait } from './lens.js'

// Shots of the hero, in metres. The character is 1.75 m tall, starts at x = 0 and faces +z.
// height = visible height, bottom = lower edge of the frame, x = where he stands in the frame.

const HAIR = 1.735 // top of his hair

/** Only the face, peeking over the bottom edge of the screen. The headline sits in the middle, above his hair. */
export function peek(aspect) {
  const height = portrait.matches ? Math.max(2.1, 1.18 / aspect) : 2.05
  const halfWidth = (height * aspect) / 2
  // Lower edge of the frame, just below the ledge he holds
  const bottom = LEDGE.top - LEDGE.visible - LEDGE.depth * TAN
  // Centred. On narrow phones he moves left just enough to keep the waving hand in the frame.
  return { height, bottom, x: Math.min(0, halfWidth - 0.64) }
}

export function fullBody(aspect) {
  return { height: Math.max(2.5, 1.36 / aspect), bottom: -0.34, x: 0 }
}

/** The way from the first shot to the second. A power instead of a plain mix, for a constant zoom speed. */
export function zoomOut(aspect, zoom) {
  const a = peek(aspect)
  const b = fullBody(aspect)
  return {
    height: a.height * (b.height / a.height) ** zoom,
    bottom: MathUtils.lerp(a.bottom, b.bottom, zoom),
  }
}

/** Where the top of his hair is on the screen, from 0 (top) to 1 (bottom). */
export function hairTop(aspect, zoom) {
  const { height, bottom } = zoomOut(aspect, zoom)
  return 1 - (HAIR - bottom) / height
}
