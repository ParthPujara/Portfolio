import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, Color, MathUtils, Vector2, Vector3 } from 'three'
import { findOnScreen, placeOnScreen, portrait } from './lens.js'

const { clamp, damp, degToRad, lerp, radToDeg, smoothstep } = MathUtils

const DEPTH = 0.3 // the light falls on a plane a little in front of him, in metres
const TAKEN = 0.24 // part of the TakeTorch clip where his hand is behind his back
const GLASS = 0.18 // from his fist to the glass of the torch, in metres
const RADIUS = 0.05 // of the glass

// Outline of the torch from the end to the glass: [radius, height]
const BODY = [[0, -0.09], [0.026, -0.09], [0.03, -0.082], [0.03, 0.055], [0.033, 0.062], [0.05, 0.105], [0.053, 0.112], [0.053, 0.138], [0.046, 0.142]]
const GRIP = [[0.0315, -0.06], [0.0335, -0.056], [0.0335, 0.03], [0.0315, 0.034]]
const outline = (points) => points.map(([x, y]) => new Vector2(x, y))

const beamVertex = /* glsl */ `
  varying vec2 vPos;
  void main() {
    vPos = position.xy;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }
`

// uApex lies behind the glass, so that the edges of the cone start at the rim of the torch
const beamFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform vec2 uApex;
  uniform vec2 uAim;
  uniform float uStart;
  uniform float uReach;
  uniform float uSpread;
  uniform float uLight;
  uniform float uTime;
  varying vec2 vPos;
  float noise(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    vec2 p = vPos - uApex;
    float along = dot(p, uAim);
    float across = p.x * uAim.y - p.y * uAim.x;
    float angle = atan(abs(across), max(along, 1e-4));
    float d = along - uStart;
    float edge = 1.0 - smoothstep(uSpread * 0.82, uSpread * 1.1, angle);
    float core = exp(-pow(angle / (uSpread * 0.5), 2.0));
    float fade = exp(-d / (uReach * 0.85)) * (1.0 - smoothstep(uReach * 1.2, uReach * 1.9, d));
    float light = step(0.0, d) * edge * (0.55 + 0.45 * core) * fade * 0.52;

    // Dust that drifts through the light
    vec2 grid = vPos * 16.0 + vec2(uTime * 0.25, uTime * 0.4);
    vec2 cell = floor(grid);
    vec2 speck = cell + 0.25 + 0.5 * vec2(noise(cell), noise(cell + 17.1));
    float dust = exp(-pow(length(grid - speck) / 0.07, 2.0)) * step(0.8, noise(cell + 3.7));
    light += dust * edge * fade * step(0.0, d) * 0.5;

    light += exp(-dot(p - uAim * uStart, p - uAim * uStart) / 0.004) * 0.9; // glare on the glass
    light += (noise(gl_FragCoord.xy) - 0.5) / 160.0; // hides colour banding
    gl_FragColor = vec4(uColor * max(light, 0.0) * uLight, 1.0);
  }
`

const target = new Vector3()
const glass = new Vector3()
const direction = new Vector3()
const UP = new Vector3(0, 1, 0)

/** Where the light points while you scroll: once over the whole text, then back to the middle. */
function followText(place, sweep, isPortrait, result) {
  const over = smoothstep(sweep, 0, 0.75)
  const settle = smoothstep(sweep, 0.75, 1)
  const along = lerp(lerp(0.04, 0.94, over), 0.46, settle)
  result.x = place.x + place.width * (isPortrait ? along : 0.45)
  result.y = place.y + place.height * (isPortrait ? 0.45 : along)
}

/** Moves the light: over the text while scrolling, then after the cursor. Without a cursor it wanders a little. */
function moveLight(beam, state, { sweep, places, pointer, still }, time, delta) {
  const { target } = beam
  const place = places.about
  followText(place, sweep, portrait.matches, target)
  if (!still) {
    const free = smoothstep(sweep, 0.98, 1)
    target.x += free * 0.18 * place.width * Math.sin(time * 0.45)
    target.y += free * 0.22 * place.height * Math.sin(time * 0.7 + 1)
    state.own = damp(state.own, free * pointer.active, 5, delta)
    // He holds the torch in front of him, so he can't point it at himself or behind him
    target.x = lerp(target.x, Math.min(pointer.x, place.x + place.width * 1.04), state.own)
    target.y = lerp(target.y, pointer.y, state.own)
  }
  state.x = still ? target.x : damp(state.x, target.x, 14, delta)
  state.y = still ? target.y : damp(state.y, target.y, 14, delta)
}

/**
 * The torch in his right hand and its beam. Scroll moves the light over the About text, later the cursor takes over.
 * It writes the cone to pose.beam, and Journey.jsx cuts the same cone out of the text.
 */
export default function Torch({ pose }) {
  const torch = useRef(null)
  const beam = useRef(null)
  const glow = useRef(null)
  const aim = useRef({ x: 0.3, y: 0.4, own: 0 })
  const [body, grip] = useMemo(() => [outline(BODY), outline(GRIP)], [])
  const corners = useMemo(() => new Float32Array(9), [])
  const uniforms = useMemo(
    () => ({
      uColor: { value: new Color('#ffe9bd') },
      uApex: { value: new Vector2() },
      uAim: { value: new Vector2(-1, 0) },
      uStart: { value: 0 },
      uReach: { value: 1 },
      uSpread: { value: 0.2 },
      uLight: { value: 0 },
      uTime: { value: 0 },
    }),
    [],
  )

  useFrame(({ camera, clock }, frameTime) => {
    const { about, torch: taken, light, places, fist, beam: result, still } = pose.current
    const isOut = about > 0 && taken > TAKEN
    torch.current.visible = isOut
    beam.current.visible = isOut && light > 0
    if (!isOut) return

    camera.updateMatrixWorld()
    moveLight(result, aim.current, pose.current, clock.elapsedTime, Math.min(frameTime, 0.1))
    placeOnScreen(target, aim.current.x, aim.current.y, DEPTH, camera)

    direction.subVectors(target, fist).normalize()
    torch.current.position.copy(fist).addScaledVector(direction, 0.035)
    torch.current.quaternion.setFromUnitVectors(UP, direction)
    torch.current.scale.setScalar(smoothstep(taken, TAKEN, TAKEN + 0.08))
    glow.current.color.setRGB(0.25 + 0.75 * light, 0.24 + 0.72 * light, 0.22 + 0.6 * light)

    // The cone, flat in front of the camera
    glass.copy(fist).addScaledVector(direction, GLASS)
    const flat = Math.hypot(direction.x, direction.y) || 1
    const ax = direction.x / flat
    const ay = direction.y / flat
    const reach = Math.hypot(target.x - glass.x, target.y - glass.y)
    const top = placeOnScreen(direction, 0.5, places.about.y, glass.z, camera).y
    const bottom = placeOnScreen(direction, 0.5, places.about.y + places.about.height, glass.z, camera).y
    const spread = clamp(Math.atan2(0.3 * (top - bottom), reach), degToRad(9), degToRad(portrait.matches ? 25 : 17))
    const start = RADIUS / Math.tan(spread)
    const length = Math.max(reach, 1) // the light goes further than a cursor that is close to him
    const { uApex, uAim, uStart, uReach, uSpread, uLight, uTime } = beam.current.material.uniforms
    uApex.value.set(glass.x - ax * start, glass.y - ay * start)
    uAim.value.set(ax, ay)
    uStart.value = start
    uReach.value = length
    uSpread.value = spread
    uLight.value = light
    uTime.value = still ? 0 : clock.elapsedTime

    // One triangle that holds the whole cone
    const { x, y } = uApex.value
    const far = start + length * 1.9
    const side = far * Math.tan(spread * 1.15) + 0.1
    const back = 0.12
    const { position } = beam.current.geometry.attributes
    position.setXYZ(0, x - ax * back, y - ay * back, glass.z)
    position.setXYZ(1, x + ax * far - ay * side, y + ay * far + ax * side, glass.z)
    position.setXYZ(2, x + ax * far + ay * side, y + ay * far - ax * side, glass.z)
    position.needsUpdate = true

    // The same cone for the text, in screen coordinates
    findOnScreen(target.set(x, y, glass.z), camera, result)
    Object.assign(result, { angle: radToDeg(Math.atan2(ax, ay)), spread: radToDeg(spread) })
  })

  return (
    <>
      <group ref={torch} visible={false}>
        <mesh>
          <latheGeometry args={[body, 28]} />
          <meshStandardMaterial color="#ffb02e" roughness={0.42} />
        </mesh>
        <mesh>
          <latheGeometry args={[grip, 28]} />
          <meshStandardMaterial color="#2a2f55" roughness={0.8} />
        </mesh>
        <mesh position-y={0.139} rotation-x={-Math.PI / 2}>
          <circleGeometry args={[0.046, 28]} />
          <meshBasicMaterial ref={glow} />
        </mesh>
      </group>
      <mesh ref={beam} frustumCulled={false} visible={false} renderOrder={2}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[corners, 3]} />
        </bufferGeometry>
        <shaderMaterial
          uniforms={uniforms}
          vertexShader={beamVertex}
          fragmentShader={beamFragment}
          blending={AdditiveBlending}
          side={2}
          transparent
          depthWrite={false}
        />
      </mesh>
    </>
  )
}
