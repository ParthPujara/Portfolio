import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  AdditiveBlending,
  DoubleSide,
  CatmullRomCurve3,
  Color,
  LatheGeometry,
  MathUtils,
  Quaternion,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three'
import { EXPERIENCE } from '../content.js'
import Halo from './Halo.jsx'
import { findOnScreen } from './lens.js'
import { ARM, CORD, LIGHTS, LIGHT_Y, POST, POST_DEPTH, STOPS, flicker } from './road.js'

const { clamp, lerp, smoothstep } = MathUtils

const REACH = CORD.z - POST_DEPTH // the arms come towards the viewer, so the cord hangs right above his hand
const CONE_DEPTH = -0.42 // the light is drawn behind him
const METAL = '#2c3a78'

const lathe = (points) => new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), 36)

// Outlines: [radius, height]
const POLE = [[0.001, 0], [0.13, 0], [0.13, 0.035], [0.1, 0.06], [0.075, 0.1], [0.062, 0.2], [0.066, 0.23], [0.045, 0.27], [0.032, 1.2], [0.028, 2.44], [0.045, 2.46], [0.045, 2.5], [0.02, 2.53], [0.03, 2.56], [0.001, 2.59]]
const SHADE = [[0.001, 0.2], [0.03, 0.2], [0.036, 0.13], [0.075, 0.115], [0.135, 0.075], [0.178, 0.02], [0.192, -0.004], [0.186, -0.008]]
const INSIDE = [[0.001, 0.105], [0.07, 0.1], [0.13, 0.062], [0.186, -0.006]]

function arm(side) {
  const end = side * ARM
  const curve = new CatmullRomCurve3([
    new Vector3(0, 2.3, 0),
    new Vector3(end * 0.12, 2.5, REACH * 0.12),
    new Vector3(end * 0.55, 2.6, REACH * 0.55),
    new Vector3(end * 0.95, 2.58, REACH * 0.95),
    new Vector3(end, LIGHT_Y + 0.19, REACH),
  ])
  return new TubeGeometry(curve, 28, 0.02, 10)
}

const flatVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

// Light that falls from the shade to the floor, with dust in it
const coneFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uLight;
  uniform float uTime;
  varying vec2 vUv;
  float noise(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    float down = 1.0 - vUv.y;
    float across = abs(vUv.x - 0.5) * 2.0 / mix(0.2, 0.92, down);
    float edge = 1.0 - smoothstep(0.62, 1.06, across);
    float light = edge * mix(0.3, 0.07, pow(down, 0.7)) * smoothstep(0.0, 0.01, down) * smoothstep(1.0, 0.8, down);
    vec2 grid = vUv * vec2(26.0, 34.0) + vec2(uTime * 0.12, uTime * 0.3);
    vec2 cell = floor(grid);
    vec2 speck = cell + 0.25 + 0.5 * vec2(noise(cell), noise(cell + 17.1));
    light += exp(-pow(length(grid - speck) / 0.06, 2.0)) * step(0.86, noise(cell + 3.7)) * edge * (1.0 - down) * 0.35;
    light += (noise(gl_FragCoord.xy) - 0.5) / 200.0; // hides colour banding
    gl_FragColor = vec4(uColor * max(light, 0.0) * uLight, 1.0);
  }
`

const poolFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uLight;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    gl_FragColor = vec4(uColor * uLight * 0.5 * exp(-d * d * 2.6) * smoothstep(1.0, 0.7, d), 1.0);
  }
`

const spot = new Vector3()
const top = new Vector3()
const along = new Vector3()
const turn = new Quaternion()
const UP = new Vector3(0, 1, 0)
const OFF = new Color('#1c2447')
const ON = new Color(1, 0.86, 0.6)

/** Hangs a cord between two points. */
function hang(cord, from, to) {
  along.subVectors(from, to)
  cord.position.addVectors(from, to).multiplyScalar(0.5)
  cord.quaternion.copy(turn.setFromUnitVectors(UP, along.clone().normalize()))
  cord.scale.set(1, along.length(), 1)
}

/** Tells the page where every lamp post is on the screen, so the texts can move with them. */
function placeSigns(pose, camera) {
  STOPS.forEach((stop, i) => {
    pose.signs[i] = findOnScreen(spot.set(stop + POST, 1, POST_DEPTH), camera, {}).x
  })
  pose.himX = findOnScreen(spot.set(pose.x, 1, 0), camera, {}).x
}

/** One light is enough for him: it moves on when the next lamp starts to burn. */
function lightHim(pose, levels) {
  const { street, lamps, road } = pose
  if (!levels) {
    street.light = 0
    return
  }
  const last = clamp(Math.ceil(lamps) - 1, 0, LIGHTS.length - 1)
  const at = ({ lamp, side }) => STOPS[lamp] + POST + side * ARM
  const before = LIGHTS[Math.max(last - 1, 0)]
  const x = lerp(at(before), at(LIGHTS[last]), smoothstep(lamps - last, 0, 0.5))
  street.position.set(x, 2, 0.75)
  street.light = Math.max(levels[last], last > 0 ? 1 - smoothstep(lamps - last, 0, 0.5) : 0) * road
}

/** Street lamps along the road. He pulls the cord of each one, and the light shows what he did there. */
export default function StreetLamps({ pose }) {
  const group = useRef(null)
  const cones = useRef(null)
  const cords = useRef(null)
  const springs = useRef(STOPS.map(() => ({ down: 1, speed: 0 })))
  const shapes = useMemo(
    () => ({ pole: lathe(POLE), shade: lathe(SHADE), inside: lathe(INSIDE), arms: { [-1]: arm(-1), 1: arm(1) } }),
    [],
  )
  const uniforms = useMemo(
    () =>
      LIGHTS.map(() => {
        const uColor = { value: new Color(1, 0.62, 0.27) }
        const uLight = { value: 0 }
        return {
          cone: { uColor, uLight, uTime: { value: 0 } },
          pool: { uColor, uLight },
          halo: { uColor, uGlow: { value: 0 } },
        }
      }),
    [],
  )

  useFrame(({ camera, clock }, frameTime) => {
    const { road, lamps, tug, x, leftFist, still } = pose.current
    group.current.visible = road > 0
    if (road === 0) {
      lightHim(pose.current, null)
      return
    }
    const delta = Math.min(frameTime, 0.05)
    const time = still ? 0 : clock.elapsedTime
    camera.updateMatrixWorld()
    placeSigns(pose.current, camera)

    const levels = LIGHTS.map((_, i) => flicker(lamps - i))
    lightHim(pose.current, levels)

    LIGHTS.forEach(({ lamp, side }, i) => {
      const hum = still ? 1 : 1 + 0.02 * Math.sin(time * 31 + i) * Math.sin(time * 7)
      const level = levels[i] * hum
      const headX = STOPS[lamp] + POST + side * ARM
      const [cone, pool, head] = cones.current.children[i].children
      const [, inside, bulb, halo] = head.children
      cone.visible = pool.visible = level > 0
      cone.material.uniforms.uLight.value = level
      cone.material.uniforms.uTime.value = time
      pool.material.uniforms.uLight.value = level
      halo.material.uniforms.uGlow.value = 1.7 * level
      inside.material.color.lerpColors(OFF, ON, level * 0.8)
      bulb.material.color.lerpColors(OFF, ON, level).multiplyScalar(1 + 0.4 * level)
      // The cone stands behind him. Seen from the camera, it still has to start at the lamp
      const { x: cx, y: cy, z: cz } = camera.position
      const further = (cz - CONE_DEPTH) / (cz - CORD.z)
      cone.position.x = cx + (headX - cx) * further
      cone.position.y = cy + (LIGHT_Y / 2 - cy) * further
      cone.scale.setScalar(further)
    })

    // Cords: his hand pulls them down. When the lamp has all its lights they roll up, so he can walk on
    STOPS.forEach((stop, i) => {
      const [cord, knob] = cords.current.children[i].children
      const spring = springs.current[i]
      const lastLight = LIGHTS.findLastIndex(({ lamp }) => lamp === i)
      const goal = lamps > lastLight + 0.9 ? 0 : 1
      if (still) spring.down = goal
      else {
        spring.speed += ((goal - spring.down) * 90 - spring.speed * 9) * delta
        spring.down += spring.speed * delta
      }
      const sway = still ? 0 : 0.012 * Math.sin(time * 1.3 + i * 2)
      top.set(stop + CORD.x, LIGHT_Y, CORD.z)
      spot.set(stop + CORD.x + sway * spring.down, lerp(2.08, CORD.y, spring.down), CORD.z)
      if (tug > 0 && Math.abs(x - stop) < 0.1) spot.lerp(leftFist, tug)
      spot.y -= 0.075
      hang(cord, top, spot)
      knob.position.copy(spot)
    })
  })

  return (
    <group ref={group} visible={false}>
      {EXPERIENCE.jobs.map(({ company }, i) => (
        <group key={company} position={[STOPS[i] + POST, 0, POST_DEPTH]}>
          <mesh geometry={shapes.pole}>
            <meshStandardMaterial color={METAL} roughness={0.55} />
          </mesh>
          {LIGHTS.filter(({ lamp }) => lamp === i).map(({ side }) => (
            <mesh key={side} geometry={shapes.arms[side]}>
              <meshStandardMaterial color={METAL} roughness={0.55} />
            </mesh>
          ))}
          {/* Shadow of the foot */}
          <mesh position-y={0.003} rotation-x={-Math.PI / 2}>
            <circleGeometry args={[0.16, 24]} />
            <meshBasicMaterial color="#020617" transparent opacity={0.5} depthWrite={false} />
          </mesh>
        </group>
      ))}
      <group ref={cones}>
        {LIGHTS.map(({ lamp, side, role }, i) => (
          <group key={`${lamp}-${role}`}>
            <mesh position={[0, LIGHT_Y / 2, CONE_DEPTH]} renderOrder={1}>
              <planeGeometry args={[1.9, LIGHT_Y]} />
              <shaderMaterial
                uniforms={uniforms[i].cone}
                vertexShader={flatVertex}
                fragmentShader={coneFragment}
                blending={AdditiveBlending}
                transparent
                depthWrite={false}
              />
            </mesh>
            <mesh position={[STOPS[lamp] + POST + side * ARM, 0.004, 0]} rotation-x={-Math.PI / 2} renderOrder={1}>
              <planeGeometry args={[2.4, 1.7]} />
              <shaderMaterial
                uniforms={uniforms[i].pool}
                vertexShader={flatVertex}
                fragmentShader={poolFragment}
                blending={AdditiveBlending}
                transparent
                depthWrite={false}
              />
            </mesh>
            <group position={[STOPS[lamp] + POST + side * ARM, LIGHT_Y, CORD.z]}>
              <mesh geometry={shapes.shade}>
                <meshStandardMaterial color="#3a4c9c" roughness={0.4} />
              </mesh>
              <mesh geometry={shapes.inside}>
                <meshBasicMaterial side={DoubleSide} />
              </mesh>
              <mesh position-y={0.012}>
                <sphereGeometry args={[0.062, 20, 14]} />
                <meshBasicMaterial />
              </mesh>
              <Halo uniforms={uniforms[i].halo} size={1.5} position-z={0.05} />
            </group>
          </group>
        ))}
      </group>
      <group ref={cords}>
        {STOPS.map((stop) => (
          <group key={stop}>
            <mesh>
              <cylinderGeometry args={[0.0055, 0.0055, 1, 6]} />
              <meshBasicMaterial color="#8d9be0" />
            </mesh>
            <mesh>
              <sphereGeometry args={[0.026, 16, 12]} />
              <meshStandardMaterial color="#ffb02e" roughness={0.45} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  )
}
