import { MathUtils } from 'three'

/**
 * One sheet of paper that folds into a paper plane.
 * Every crease of a classic plane runs through the nose, the middle of the top edge. So the sheet is a fan of
 * panels around the nose, and each panel only has to know which folds it takes part in.
 * The flat sheet is 1 high and centred on 0. The nose points to +y and the top of the plane to +z.
 */
const { clamp, degToRad, smoothstep } = MathUtils

const CORNER = degToRad(45) // 1st fold: both top corners to the middle
const EDGE = degToRad(22.5) // 2nd fold: the slanted edges to the middle
const WING = degToRad(7) // 3rd fold: the middle drops down, the wings stay up
const DROP = degToRad(84)
const LIFT = degToRad(12)

// Angles are measured from the middle line. "shade" keeps the creases faintly visible on the flat sheet.
const PANELS = [
  { to: 7, shade: 1 },
  { to: 22.5, wing: true, shade: 0.982 },
  { to: 38, edge: true, wing: true, shade: 1 },
  { to: 45, edge: true, shade: 1 },
  { to: 52, corner: true, edge: true, shade: 0.982 },
  { to: 67.5, corner: true, edge: true, wing: true, shade: 0.982 },
  { to: 83, corner: true, wing: true, shade: 0.982 },
  { to: 90, corner: true, shade: 0.982 },
]

/** Fills an array with the corners of all triangles of the flat sheet. */
function layOut(aspect) {
  const half = aspect / 2
  const cornerAngle = Math.atan(half)
  const border = (angle) => {
    const x = Math.tan(angle)
    return x < half ? [x, -0.5] : [half, 0.5 - half / x]
  }
  const vertices = []
  for (const side of [1, -1]) {
    let from = 0
    for (const panel of PANELS) {
      const to = degToRad(panel.to)
      const rim = [border(from), border(clamp(cornerAngle, from, to)), border(to)]
      for (const i of [0, 1]) {
        for (const [x, y] of [[0, 0.5], rim[i], rim[i + 1]]) vertices.push({ x, y, side, panel })
      }
      from = to
    }
  }
  return vertices
}

// Turns a point around a crease through the nose. Positive angles lift it towards the viewer.
const point = { x: 0, y: 0, z: 0 }
function turn(crease, angle) {
  const sin = Math.sin(crease)
  const cos = Math.cos(crease)
  const along = point.x * sin - point.y * cos
  const away = point.x * cos + point.y * sin
  const turned = away * Math.cos(angle) - point.z * Math.sin(angle)
  point.z = away * Math.sin(angle) + point.z * Math.cos(angle)
  point.x = along * sin + turned * cos
  point.y = -along * cos + turned * sin
}

export const VERTEX_COUNT = PANELS.length * 12

export class Paper {
  positions = new Float32Array(VERTEX_COUNT * 3)
  shades = new Float32Array(PANELS.length * 12).map((_, i) => PANELS[Math.floor(i / 6) % PANELS.length].shade)

  /** folded: 0 = flat sheet, 1 = paper plane */
  fold(aspect, folded) {
    if (aspect !== this.aspect) {
      this.aspect = aspect
      this.flat = layOut(aspect)
    }
    // One after the other, or the paper would tear. Not quite closed, so the layers don't touch.
    const corner = 0.985 * Math.PI * smoothstep(folded, 0, 0.38)
    const edge = 0.97 * Math.PI * smoothstep(folded, 0.38, 0.72)
    const wing = smoothstep(folded, 0.72, 1)

    this.flat.forEach(({ x, y, side, panel }, i) => {
      point.x = x
      point.y = y - 0.5
      point.z = 0
      if (panel.corner) turn(CORNER, corner)
      if (panel.edge) turn(EDGE, edge)
      if (panel.wing) turn(WING, (LIFT - DROP) * wing)
      turn(0, DROP * wing)
      this.positions[i * 3] = point.x * side
      this.positions[i * 3 + 1] = point.y + 0.5
      this.positions[i * 3 + 2] = point.z
    })
  }
}
