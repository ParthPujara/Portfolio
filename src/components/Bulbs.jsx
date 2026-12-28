import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, CatmullRomCurve3, Color, LatheGeometry, MathUtils, Vector2, Vector3 } from 'three'
import { LINKS } from '../content.js'
import Halo from './Halo.jsx'
import { placeOnScreen } from './lens.js'
import { waitFor } from './loading.js'
import { drawLogo, newLogo } from './logo.js'

const { clamp, damp, lerp } = MathUtils

const DEPTH = 0.45 // where the bulbs hang, in metres. In front of him, so they light his face
const FIRST_DROP = 0.75 // seconds. He pops up first
const NEXT_DROP = 0.14 // seconds between two bulbs
const PULL = 0.2 // how far a click pulls a bulb down, in bulb sizes

// Outline of a bulb that is 1 wide, from the bottom to the neck: [radius, height]
const GLASS = [[0.001, -0.5], [0.2, -0.46], [0.38, -0.325], [0.485, -0.1], [0.485, 0.08], [0.4, 0.29], [0.27, 0.44], [0.19, 0.55], [0.17, 0.66]]
// Its socket, with the ridges of the thread
const SOCKET = [[0.18, 0.56], [0.2, 0.58], [0.2, 0.63], [0.185, 0.645], [0.2, 0.66], [0.185, 0.675], [0.2, 0.69], [0.2, 0.8], [0.15, 0.86], [0.05, 0.9], [0.001, 0.9]]

const glassVertex = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vPos;
  void main() {
    vNormal = normal; // the bulb always faces the camera
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

// Glass is mostly its edge and what it reflects: a window at the top left and the blue light from below
const glassFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uGlow;
  varying vec3 vNormal;
  varying vec3 vPos;
  void main() {
    vec3 n = normalize(vNormal);
    float edge = pow(1.0 - clamp(n.z, 0.0, 1.0), 2.4);
    vec3 color = mix(vec3(0.3, 0.42, 0.95), uColor, 0.25 + 0.6 * min(uGlow, 1.0)) * edge * (0.4 + 0.75 * uGlow);
    vec2 pane = abs(vec2(n.x + 0.64 + 0.2 * n.y, n.y - 0.4) / vec2(0.1, 0.24));
    float window = smoothstep(1.0, 0.75, max(pane.x, pane.y)) * smoothstep(0.03, 0.12, pane.y);
    color += vec3(0.75, 0.82, 1.0) * window * 0.42;
    color += vec3(0.2, 0.32, 1.0) * smoothstep(-0.45, -0.95, n.y) * 0.35;
    color += uColor * uGlow * 0.3 * exp(-dot(vPos.xy, vPos.xy) * 7.0);
    gl_FragColor = vec4(color, edge * 0.4 + window * 0.3);
  }
`

const wireVertex = /* glsl */ `
  varying vec2 vPos;
  void main() {
    vPos = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

// The filament is a wire bent into the logo, and hangs on two thin wires from the neck
const wireFragment = /* glsl */ `
  uniform sampler2D uLogo; // red = outline, green = inside, blue = light around it
  uniform vec3 uColor;
  uniform vec3 uHot;
  uniform float uGlow;
  varying vec2 vPos;
  void main() {
    vec2 uv = vPos / 0.62 + 0.5;
    float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
    vec3 logo = texture2D(uLogo, uv).rgb * inside;
    float t = smoothstep(0.24, 0.6, vPos.y);
    float wires = smoothstep(0.013, 0.004, abs(abs(vPos.x) - mix(0.13, 0.05, t))) * step(0.24, vPos.y) * step(vPos.y, 0.6);
    vec3 hot = mix(uColor, uHot, smoothstep(0.35, 1.0, uGlow));
    vec3 color = hot * (logo.r * (0.5 + 0.8 * uGlow) + logo.g * (0.22 + 0.7 * uGlow) + logo.b * 0.75 * uGlow);
    color += uColor * wires * (0.25 + 0.3 * uGlow);
    gl_FragColor = vec4(color, 1.0);
  }
`

function lathe(outline, isSmooth) {
  const points = isSmooth
    ? new CatmullRomCurve3(outline.map(([x, y]) => new Vector3(x, y, 0))).getPoints(32)
    : outline.map(([x, y]) => ({ x, y }))
  return new LatheGeometry(points.map(({ x, y }) => new Vector2(Math.max(x, 0), y)), 40)
}

/** Every colour channel is a part of the light, see wireFragment. */
function drawWire(context, outline) {
  context.fillStyle = '#000'
  context.fillRect(-2, -2, 30, 30)
  context.globalCompositeOperation = 'lighter'
  context.shadowColor = context.fillStyle = '#00f'
  context.shadowBlur = 34
  context.fill(outline)
  context.shadowBlur = 0
  context.shadowColor = 'transparent'
  context.fillStyle = '#0f0'
  context.fill(outline)
  context.strokeStyle = '#f00'
  context.lineWidth = 0.9
  context.stroke(outline)
}

const newBulb = () => ({
  drop: 0, // 0 = pulled up out of the picture, 1 = hanging in its place
  dropSpeed: 0,
  angle: 0,
  spin: 0,
  pull: 0,
  pullSpeed: 0,
  glow: 0,
  aside: 0, // how far it is from its place on the screen, in screen heights
  low: 0,
})

/** Moves the value like a weight on a spring. */
function spring(state, value, speed, goal, stiffness, friction, delta) {
  state[speed] += ((goal - state[value]) * stiffness - state[speed] * friction) * delta
  state[value] += state[speed] * delta
}

/** The cursor pushes the bulb aside. Gently, so it can still be clicked. */
function push(state, pointer, last, place, aspect, delta) {
  if (!pointer.here || !last.here) return
  const x = (pointer.x - place.x - place.width / 2) * aspect
  const y = pointer.y - place.y - place.height / 2
  if (Math.hypot(x, y) > place.height * 0.75) return
  const speed = ((pointer.x - last.x) * aspect) / Math.max(delta, 0.008)
  state.spin = clamp(state.spin + speed * 0.5, -0.75, 0.75)
}

/** Tells the page where the bulbs are, and lights him up. */
function report(pose, bulbs) {
  let sum = 0
  pose.lamp.set(0, 0, 0)
  bulbs.forEach(({ drop, aside, low, glow, position }, i) => {
    Object.assign(pose.links[i], { drop, aside, low })
    const light = glow ** 3 * clamp(drop, 0, 1)
    sum += light
    pose.lamp.addScaledVector(position, light)
  })
  if (sum > 0) pose.lamp.divideScalar(sum)
  pose.lampLight = sum
}

const slot = new Vector3()
const slotTop = new Vector3()
const pivot = new Vector3()

/**
 * The links in the hero: light bulbs on long cords, the filament is the logo.
 * They hang where the page has its links (Hero.jsx), so CSS decides the layout and the links stay real links.
 */
export default function Bulbs({ pose }) {
  const group = useRef(null)
  const bulbs = useRef(LINKS.map(() => ({ ...newBulb(), position: new Vector3() })))
  const last = useRef({ x: 0, y: 0, here: 0 })
  const waited = useRef(-FIRST_DROP)
  const glass = useMemo(() => lathe(GLASS, true), [])
  const socket = useMemo(() => lathe(SOCKET, false), [])
  const materials = useMemo(
    () =>
      LINKS.map(() => {
        const uGlow = { value: 0 }
        const uColor = { value: new Color(1, 0.6, 0.24) }
        return {
          halo: { uColor: { value: new Color(1, 0.5, 0.17) }, uGlow: { value: 0 } },
          wire: { uColor, uHot: { value: new Color(1, 0.94, 0.8) }, uLogo: { value: newLogo() }, uGlow },
          glass: { uColor, uGlow: { value: 0 } },
        }
      }),
    [],
  )

  useEffect(() => {
    LINKS.forEach(({ icon }, i) => {
      waitFor(drawLogo(materials[i].wire.uLogo.value, icon, drawWire))
    })
  }, [materials])

  useEffect(
    () => () => {
      glass.dispose()
      socket.dispose()
      materials.forEach(({ wire }) => wire.uLogo.value.dispose())
    },
    [glass, socket, materials],
  )

  useFrame(({ camera, clock, size }, frameTime) => {
    const { isOpen, hang, links, places, pointer, still } = pose.current
    const delta = Math.min(frameTime, 0.05)
    const time = clock.elapsedTime
    const aspect = size.width / size.height
    if (isOpen) waited.current = hang > 0.02 ? waited.current + delta : 0

    const isOut = places.links.length > 0 && (hang > 0 || bulbs.current.some(({ drop }) => drop > 0.02))
    group.current.visible = isOut
    if (isOut) camera.updateMatrixWorld()

    group.current.children.forEach((bulb, i) => {
      const place = places.links[i]
      const state = bulbs.current[i]
      const { near, held, on } = links[i]
      if (!isOut || !place) {
        Object.assign(state, newBulb())
        return
      }
      const x = place.x + place.width / 2
      placeOnScreen(slot, x, place.y + place.height / 2, DEPTH, camera)
      placeOnScreen(slotTop, x, place.y, DEPTH, camera)
      placeOnScreen(pivot, x, -0.04, DEPTH, camera)
      const scale = 2 * (slotTop.y - slot.y)
      const length = pivot.y - slot.y

      const goal = waited.current > i * NEXT_DROP ? hang : 0
      if (still) Object.assign(state, { drop: hang, angle: 0, pull: held * PULL })
      else {
        spring(state, 'drop', 'dropSpeed', goal, 62, 9, delta)
        spring(state, 'pull', 'pullSpeed', held * PULL, 240, 13, delta)
        push(state, pointer, last.current, place, aspect, delta)
        // A pendulum: long cords swing slowly. It calms down under the cursor
        spring(state, 'angle', 'spin', 0.018 * Math.sin(time * 0.8 + i * 2.1), 14 / (0.35 + length), near ? 3 : 1, delta)
      }

      // They take turns in glowing up a little. A bulb that was clicked stays on
      const turn = (time / 2.2) % (LINKS.length + 1)
      const hint = still || turn < i || turn > i + 1 ? 0 : 0.28 * Math.sin(Math.PI * (turn - i)) ** 2
      const goalGlow = Math.max(0.4 + hint, on * 0.8, near) + 0.3 * held
      state.glow = damp(state.glow, goalGlow * clamp(state.drop, 0, 1), goalGlow > state.glow ? 13 : 3.5, delta)

      bulb.position.copy(pivot)
      bulb.rotation.z = state.angle
      const [cord, lamp] = bulb.children
      lamp.position.y = lerp(1.3 * scale, -length, state.drop) - state.pull * scale
      lamp.scale.setScalar(scale)
      // The logo faces the camera, also at the edge of the picture
      lamp.rotation.y = Math.atan2(camera.position.x - pivot.x, camera.position.z - DEPTH)
      const perMetre = place.height / scale
      state.aside = Math.sin(state.angle) * -lamp.position.y * perMetre
      state.low = (-lamp.position.y * Math.cos(state.angle) - length) * perMetre
      const cordEnd = lamp.position.y + 0.88 * scale
      cord.scale.set(0.022 * scale, Math.max(0.5 - cordEnd, 1e-3), 0.022 * scale)
      cord.position.y = (cordEnd + 0.5) / 2

      const [halo, wire, , cover] = lamp.children
      wire.material.uniforms.uGlow.value = state.glow
      cover.material.uniforms.uGlow.value = state.glow
      halo.material.uniforms.uGlow.value = 1.5 * state.glow ** 1.5
      lamp.getWorldPosition(state.position)
    })
    Object.assign(last.current, { x: pointer.x, y: pointer.y, here: pointer.here })
    report(pose.current, bulbs.current)
  })

  return (
    <group ref={group} visible={false}>
      {LINKS.map(({ name }, i) => (
        <group key={name}>
          <mesh frustumCulled={false}>
            <boxGeometry />
            <meshBasicMaterial color="#33427f" />
          </mesh>
          <group>
            <Halo uniforms={materials[i].halo} size={7} position-z={-0.55} />
            <mesh position-y={0.05} frustumCulled={false} renderOrder={2}>
              <planeGeometry args={[1, 1.2]} />
              <shaderMaterial
                uniforms={materials[i].wire}
                vertexShader={wireVertex}
                fragmentShader={wireFragment}
                blending={AdditiveBlending}
                transparent
                depthWrite={false}
              />
            </mesh>
            <mesh geometry={socket} frustumCulled={false}>
              <meshStandardMaterial color="#7a5b3a" roughness={0.45} />
            </mesh>
            <mesh geometry={glass} frustumCulled={false} renderOrder={3}>
              <shaderMaterial
                uniforms={materials[i].glass}
                vertexShader={glassVertex}
                fragmentShader={glassFragment}
                premultipliedAlpha
                transparent
                depthWrite={false}
              />
            </mesh>
          </group>
        </group>
      ))}
    </group>
  )
}
