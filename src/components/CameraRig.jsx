import { useFrame } from '@react-three/fiber'
import { MathUtils } from 'three'
import { TAN, portrait } from './lens.js'
import { road } from './road.js'
import { fullBody, peek, zoomOut } from './shots.js'

// More shots, see shots.js

/** He stands on one side with the text on the other. On portrait screens he is smaller, with the text above him. */
function beside(aspect) {
  if (portrait.matches) {
    const height = Math.max(4, 1.9 / aspect)
    return { height, bottom: -0.1 * height, x: height * aspect * 0.17 }
  }
  const height = Math.max(2.4, 3.5 / aspect)
  return { height, bottom: -0.13 * height, x: height * aspect * 0.245 }
}

/** Beside the letter. Portrait screens need the room for the form, so he is only visible from the waist up. */
function letter(aspect) {
  if (!portrait.matches) return beside(aspect)
  const height = Math.max(3.1, 1.5 / aspect)
  return { height, bottom: 1.8 - 0.4 * height, x: height * aspect * 0.17 }
}

/** Follows him along the path and moves the camera from shot to shot. */
export default function CameraRig({ pose }) {
  useFrame(({ camera, size }) => {
    const aspect = size.width / size.height
    const a = peek(aspect)
    const b = fullBody(aspect)
    const c = beside(aspect)
    const d = letter(aspect)
    const e = road(aspect)
    const t = pose.current.zoom
    const u = pose.current.beside
    const v = pose.current.closer
    const w = pose.current.road
    const wide = zoomOut(aspect, t)
    // Powers here too, for a constant zoom speed
    const height = wide.height * (c.height / b.height) ** u * (d.height / c.height) ** v * (e.height / c.height) ** w
    const bottom =
      wide.bottom +
      (c.bottom - b.bottom) * u +
      (d.bottom - c.bottom) * v +
      (e.bottom - c.bottom) * w
    // Wait until his arm is down before centring him, so the hand stays in the frame
    const aside = MathUtils.lerp(a.x, b.x, MathUtils.smoothstep(t, 0.8, 1)) + (c.x * pose.current.side - b.x) * u
    const x = MathUtils.lerp(aside, e.x, w)
    // On portrait screens he needs the full width to wave goodbye
    const middle = portrait.matches ? 1 - 0.9 * v * pose.current.mail.cheer : 1

    camera.position.set(pose.current.x, bottom + height / 2, height / 2 / TAN)
    camera.rotation.set(0, 0, 0)
    // Slide the picture instead of the camera, so he always faces the viewer
    camera.setViewOffset(size.width, size.height, (-x * middle * size.height) / height, 0, size.width, size.height)
  })
  return null
}
