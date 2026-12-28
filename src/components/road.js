import { EXPERIENCE } from '../content.js'
import { TAN, portrait } from './lens.js'

// The road of his experience: one street lamp per job, one light on it per role. All sizes in metres.

const FIRST_STOP = 6.2 // where he stops at the first lamp
const SPACING = 2.8 // from lamp to lamp
export const STOPS = EXPERIENCE.jobs.map((_, i) => FIRST_STOP + i * SPACING)

export const CORD = { x: 0.385, y: 1.254, z: 0.224 } // where he grabs the cord, seen from his feet. Matches the "Pull" clip
export const POST = 0.86 // from him to the lamp post
export const POST_DEPTH = -0.3
export const LIGHT_Y = 2.3 // lower edge of the lamp shades
export const ARM = POST - CORD.x // from the post to the light

/** All lights in the order he switches them on: which lamp, and which side of it (-1 = left). */
export const LIGHTS = EXPERIENCE.jobs.flatMap(({ roles }, lamp) =>
  roles.map((_, role) => ({ lamp, role, side: role % 2 ? 1 : -1, isLast: role === roles.length - 1 })),
)

/** The shot for the road: wider than the others, so the next lamp is waiting in the dark. See CameraRig.jsx. */
export function road(aspect) {
  if (portrait.matches) {
    const height = Math.max(aspect > 0.5 ? 5.4 : 5.15, 2.1 / aspect) // shorter screens need more room for the text
    return { height, bottom: -0.08 * height, x: -0.28 * height * aspect }
  }
  const height = Math.max(3.2, 4.7 / aspect)
  return { height, bottom: -0.13 * height, x: -0.25 * height * aspect }
}

/**
 * Where the text goes while he stands next to a lamp, as parts of the screen (0 to 1):
 * rest = the lamp post, room = from there to the next lamp, under = lower edge of the lamp shades.
 */
export function besideLamp(aspect) {
  const { height, bottom, x } = road(aspect)
  const distance = height / 2 / TAN
  const perMetre = distance / (distance - POST_DEPTH) / (height * aspect)
  const lightAbove = ((LIGHT_Y - bottom - height / 2) * distance) / (distance - CORD.z)
  return {
    rest: 0.5 + x / (height * aspect) + POST * perMetre,
    room: (SPACING - ARM - 0.25) * perMetre,
    under: 0.5 - lightAbove / height,
  }
}

/** An old lamp: it flickers twice before it stays on. */
export function flicker(t) {
  if (t <= 0) return 0
  if (t >= 1) return 1
  const steps = [[0, 0], [0.12, 0.85], [0.22, 0.08], [0.36, 0.7], [0.46, 0.2], [0.7, 1], [1, 1]]
  const next = steps.findIndex(([at]) => at > t)
  const [[a, from], [b, to]] = [steps[next - 1], steps[next]]
  return from + ((to - from) * (t - a)) / (b - a)
}
