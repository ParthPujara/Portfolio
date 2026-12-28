import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  AdditiveBlending,
  CatmullRomCurve3,
  Color,
  CubicBezierCurve3,
  DoubleSide,
  MathUtils,
  Matrix4,
  Quaternion,
  Vector3,
} from 'three'
import { placeOnScreen } from './lens.js'
import { Paper, VERTEX_COUNT } from './origami.js'

const { lerp, smoothstep } = MathUtils

const DEPTH = 0.35 // the open letter hangs a little in front of him, in metres
const SIZE = 0.36 // length of the paper before folding while he holds it, in metres
const TAKEN = 0.15 // part of the Throw clip where his hand is behind his back and gets the plane
const TRAIL = 48 // points along the dashed line behind the plane
const TRAIL_WIDTH = 0.007 // half of it, in metres

// How he holds it: where the nose points and where the top of the plane faces
const HELD_NOSE = new Vector3(-0.93, 0.3, 0.2).normalize()
const HELD_TOP = new Vector3(0.25, 0.7, 0.66)
const HELD_AT = new Vector3(-0.07, 0.05, 0.045) // from his fingers to the middle of the plane, in metres
const FLYING_TOP = new Vector3(0, 0.35, 1)

const paperVertex = /* glsl */ `
  attribute float aShade;
  varying float vShade;
  varying vec3 vWorld;
  void main() {
    vShade = aShade;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

// Flat and facing the viewer it has exactly the CSS color of the letter, so the two can swap unnoticed
const paperFragment = /* glsl */ `
  uniform vec3 uPaper;
  uniform vec3 uShadow;
  varying float vShade;
  varying vec3 vWorld;
  void main() {
    vec3 normal = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    normal *= normal.z < 0.0 ? -1.0 : 1.0;
    float light = 1.0 - 0.75 * (1.0 - normal.z) + dot(normal.xy, vec2(-0.3, 0.38));
    gl_FragColor = vec4(mix(uShadow, uPaper, clamp(light, 0.0, 1.0)), 1.0);
    #include <colorspace_fragment>
    gl_FragColor.rgb *= vShade;
  }
`

const trailVertex = /* glsl */ `
  attribute vec2 aAlong; // x = position on the flight path, y = 0 at the end of the trail, 1 at the plane
  varying vec2 vAlong;
  varying float vAcross;
  void main() {
    vAlong = aAlong;
    vAcross = uv.y;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }
`

const trailFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uDashes;
  uniform float uStrength;
  varying vec2 vAlong;
  varying float vAcross;
  void main() {
    float dash = abs(fract(vAlong.x * uDashes) - 0.5) * 2.0;
    float edge = fwidth(vAlong.x * uDashes) * 2.0;
    float line = smoothstep(0.42 - edge, 0.42 + edge, dash) * smoothstep(1.0, 0.6, abs(vAcross));
    gl_FragColor = vec4(uColor, line * vAlong.y * uStrength);
    #include <colorspace_fragment>
  }
`

const starVertex = /* glsl */ `
  varying vec2 vPos;
  void main() {
    vPos = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const starFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uGlow;
  varying vec2 vPos;
  void main() {
    vec2 p = abs(vPos) * 2.0;
    float d = length(p);
    float rays = exp(-p.x * 60.0) * exp(-p.y * 7.0) + exp(-p.y * 60.0) * exp(-p.x * 7.0);
    float light = (exp(-d * d * 900.0) * 1.6 + rays + 0.16 * exp(-d * 9.0)) * smoothstep(1.0, 0.5, d);
    gl_FragColor = vec4(uColor * light * uGlow, 1.0);
  }
`

const basis = new Matrix4()
const [side, up, nose, topLeft, bottomRight, centre, star, held, a, b, c] = Array.from(
  { length: 11 },
  () => new Vector3(),
)
const heldTurn = new Quaternion()

/** Turns the plane so that its nose and its top face the given directions. */
function steer(target, direction, top) {
  nose.copy(direction).normalize()
  side.crossVectors(nose, top).normalize()
  up.crossVectors(side, nose)
  return target.setFromRotationMatrix(basis.makeBasis(side, nose, up))
}

/** A thin strip along the part of the path that the plane has just flown. */
function drawTrail(mesh, path, end, length, strength) {
  mesh.visible = strength > 0.01 && end > 0.01
  if (!mesh.visible) return
  const { position, aAlong } = mesh.geometry.attributes
  for (let i = 0; i < TRAIL; i++) {
    const along = i / (TRAIL - 1)
    const u = Math.max(0, end - length * (1 - along))
    path.getPoint(u, a)
    path.getTangent(u, b)
    const flat = Math.hypot(b.x, b.y) || 1
    for (const [k, sign] of [[0, 1], [1, -1]]) {
      position.setXYZ(i * 2 + k, a.x - (sign * TRAIL_WIDTH * b.y) / flat, a.y + (sign * TRAIL_WIDTH * b.x) / flat, a.z)
      aAlong.setXY(i * 2 + k, u, along * along)
    }
  }
  position.needsUpdate = true
  aAlong.needsUpdate = true
  mesh.material.uniforms.uStrength.value = strength
}

/**
 * The letter as a real sheet of paper. While it lies open the HTML form covers it exactly.
 * Scroll (pose.letter): he throws the plane and it unfolds into the letter.
 * Sending (pose.mail): the letter folds up, flies back to his hand, and he throws it into the sky, where it becomes a star.
 */
export default function PaperPlane({ pose }) {
  const sheet = useRef(null)
  const trail = useRef(null)
  const spark = useRef(null)
  const paper = useMemo(() => new Paper(), [])
  const paths = useMemo(
    () => ({
      arrive: new CubicBezierCurve3(),
      back: new CubicBezierCurve3(),
      launch: new CatmullRomCurve3(Array.from({ length: 7 }, () => new Vector3()), false, 'centripetal'),
    }),
    [],
  )
  const uniforms = useMemo(
    () => ({
      paper: { uPaper: { value: new Color('#eef1ff') }, uShadow: { value: new Color('#5a6cc4') } },
      trail: { uColor: { value: new Color('#a9b8ff') }, uDashes: { value: 16 }, uStrength: { value: 0 } },
      star: { uColor: { value: new Color('#dfe6ff') }, uGlow: { value: 0 } },
    }),
    [],
  )
  const strip = useMemo(() => {
    const index = []
    for (let i = 0; i < TRAIL - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    return {
      index: new Uint16Array(index),
      position: new Float32Array(TRAIL * 6),
      uv: new Float32Array(TRAIL * 4).map((_, i) => (i % 4 === 1 ? 1 : i % 4 === 3 ? -1 : 0)),
      along: new Float32Array(TRAIL * 4),
    }
  }, [])

  useFrame(({ camera, clock }) => {
    const { contact, mail, hand, places, starSpot } = pose.current
    const page = places.letter
    const letter = pose.current.letter * mail.open
    const taken = smoothstep(pose.current.toss * mail.toss, TAKEN, TAKEN + 0.05)
    sheet.current.visible = contact > 0 && taken > 0 && mail.launch < 1
    const glow = contact * mail.star

    // Where the open letter is, in metres
    camera.updateMatrixWorld()
    placeOnScreen(topLeft, page.x, page.y, DEPTH, camera)
    placeOnScreen(bottomRight, page.x + page.width, page.y + page.height, DEPTH, camera)
    centre.addVectors(topLeft, bottomRight).multiplyScalar(0.5)
    placeOnScreen(star, starSpot.x, starSpot.y, 0, camera)
    const height = topLeft.y - bottomRight.y
    held.addVectors(hand, HELD_AT)
    const aspect = (bottomRight.x - topLeft.x) / height

    const { position, quaternion, scale } = sheet.current
    const { arrive, back, launch } = paths
    let folded
    let size
    if (mail.launch > 0) {
      // One loop, then off into the distance
      const r = 0.2 * height
      a.set((held.x + star.x) / 2, lerp(held.y, star.y, 0.45), 0.3) // middle of the loop
      const [p0, p1, p2, p3, p4, p5, p6] = launch.points
      p0.copy(held)
      p1.set(a.x, a.y - r, 0.4)
      p2.set(a.x - r, a.y, 0.35)
      p3.set(a.x, a.y + r, 0.3)
      p4.set(a.x + r, a.y, 0.25)
      p5.set(a.x - 0.2 * r, a.y - 0.75 * r, 0.2)
      p6.copy(star)
      const u = mail.launch
      launch.getPoint(u, position)
      steer(quaternion, launch.getTangent(u, c), FLYING_TOP)
      quaternion.slerp(steer(heldTurn, HELD_NOSE, HELD_TOP), 1 - smoothstep(u, 0, 0.12))
      folded = 1
      size = SIZE * lerp(1, 0.14, smoothstep(u, 0.4, 1))
      drawTrail(trail.current, launch, u, 0.6, contact * (1 - smoothstep(u, 0.92, 1)))
    } else if (mail.back > 0) {
      // Up, over and down into his hand
      const u = mail.back
      back.v0.copy(centre)
      back.v1.copy(centre).y += 0.2 * height
      back.v2.set(lerp(centre.x, held.x, 0.75), Math.max(centre.y + 0.25 * height, held.y + 0.35), DEPTH)
      back.v3.copy(held)
      back.getPoint(u, position)
      steer(quaternion, back.getTangent(Math.min(u, 0.99), c), FLYING_TOP)
      quaternion.slerp(steer(heldTurn, HELD_NOSE, HELD_TOP), smoothstep(u, 0.7, 1))
      folded = mail.fold
      size = lerp(height, SIZE, smoothstep(u, 0, 0.55))
      drawTrail(trail.current, back, u, 0.5, 0.8 * contact * Math.sin(Math.PI * u))
    } else {
      // From his hand it dips, climbs and opens
      const u = smoothstep(letter, 0, 0.66)
      arrive.v0.copy(held)
      arrive.v1.copy(held).addScaledVector(HELD_NOSE, 0.7)
      arrive.v2.copy(centre).y -= 0.9 * height
      arrive.v3.copy(centre)
      arrive.getPoint(u, position)
      steer(quaternion, arrive.getTangent(u, c), FLYING_TOP)
      quaternion.slerp(steer(heldTurn, HELD_NOSE, HELD_TOP), 1 - smoothstep(u, 0, 0.15))
      folded = Math.max(1 - smoothstep(letter, 0.52, 1), mail.fold)
      size = lerp(SIZE * taken, height, smoothstep(letter, 0.3, 0.95))
      drawTrail(trail.current, arrive, u, 0.55, contact * Math.sin(Math.PI * u))
    }
    scale.setScalar(Math.max(size, 1e-3))

    if (sheet.current.visible) {
      paper.fold(aspect, folded)
      sheet.current.geometry.attributes.position.needsUpdate = true
    }

    const twinkle = 0.85 + 0.15 * Math.sin(clock.elapsedTime * 2.6)
    spark.current.visible = glow > 0.01
    spark.current.position.copy(star)
    spark.current.scale.setScalar(0.65 + 0.75 * mail.flash)
    spark.current.material.uniforms.uGlow.value = glow * (twinkle + 1.4 * mail.flash)
  })

  return (
    <>
      <mesh ref={sheet} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[paper.positions, 3]} count={VERTEX_COUNT} />
          <bufferAttribute attach="attributes-aShade" args={[paper.shades, 1]} count={VERTEX_COUNT} />
        </bufferGeometry>
        <shaderMaterial
          uniforms={uniforms.paper}
          vertexShader={paperVertex}
          fragmentShader={paperFragment}
          side={DoubleSide}
        />
      </mesh>
      <mesh ref={trail} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="index" args={[strip.index, 1]} />
          <bufferAttribute attach="attributes-position" args={[strip.position, 3]} />
          <bufferAttribute attach="attributes-uv" args={[strip.uv, 2]} />
          <bufferAttribute attach="attributes-aAlong" args={[strip.along, 2]} />
        </bufferGeometry>
        <shaderMaterial
          uniforms={uniforms.trail}
          vertexShader={trailVertex}
          fragmentShader={trailFragment}
          side={DoubleSide}
          transparent
          depthWrite={false}
        />
      </mesh>
      <mesh ref={spark} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
        <shaderMaterial
          uniforms={uniforms.star}
          vertexShader={starVertex}
          fragmentShader={starFragment}
          blending={AdditiveBlending}
          transparent
          depthWrite={false}
        />
      </mesh>
    </>
  )
}
