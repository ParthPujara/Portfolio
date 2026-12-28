import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  AdditiveBlending,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  LatheGeometry,
  MathUtils,
  Vector2,
  Vector3,
  Vector4,
} from 'three'
import { SKILLS } from '../content.js'
import Halo from './Halo.jsx'
import { TAN, placeOnScreen, portrait } from './lens.js'
import { waitFor } from './loading.js'
import { drawLogo, newLogo } from './logo.js'

const { clamp, damp, lerp, smoothstep } = MathUtils

const DEPTH = 0.12 // where the lanterns hang, in metres. 0 is the middle of his body
const HELD = 0.3 // height of the first lantern in his hands, in metres
const FAR = 54 // small lanterns in the distance
const STAGGER = 0.55 // part of the rise that is spent waiting for the others

// Outline of a paper lantern that is 1 high, from the opening at the bottom to the top: [radius, height]
const OUTLINE = [[0.25, -0.5], [0.275, -0.47], [0.33, -0.33], [0.385, -0.12], [0.41, 0.08], [0.395, 0.25], [0.32, 0.4], [0.18, 0.48], [0.001, 0.5]]

const lanternVertex = /* glsl */ `
  varying vec3 vPos;
  varying vec3 vNormal;
  void main() {
    vPos = position;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const lanternFragment = /* glsl */ `
  uniform vec3 uFlame;
  uniform vec3 uPaper;
  uniform vec3 uTop;
  uniform vec3 uInk;
  uniform sampler2D uLogo;
  uniform float uGlow;
  varying vec3 vPos;
  varying vec3 vNormal;
  void main() {
    float h = vPos.y + 0.5;
    vec3 color = mix(uFlame, uPaper, smoothstep(0.02, 0.42, h));
    color = mix(color, uTop, smoothstep(0.42, 1.02, h));
    float facing = abs(vNormal.z);
    float rib = abs(fract(atan(vPos.x, vPos.z) * 1.2732 + 0.5) - 0.5); // 8 wires inside the paper
    color *= 1.0 - 0.13 * (1.0 - smoothstep(0.0, 0.05, rib));
    color = mix(color * vec3(0.78, 0.5, 0.36), color, smoothstep(0.0, 0.75, facing));
    color *= mix(0.6, 1.0, smoothstep(0.0, 0.035, h)); // ring at the opening
    if (!gl_FrontFacing) color = uFlame * 1.1;
    else {
      vec2 uv = (vPos.xy - vec2(0.0, 0.045)) / 0.5 + 0.5;
      float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0) * step(0.0, vPos.z);
      color = mix(color, uInk, texture2D(uLogo, uv).a * inside * 0.93);
    }
    gl_FragColor = vec4(color * uGlow, 1.0);
    #include <colorspace_fragment>
  }
`

const farVertex = /* glsl */ `
  attribute vec4 aSeed; // x and y = place, z = size, w = own speed and rhythm
  uniform float uTime;
  uniform float uRise;
  uniform float uX;
  uniform float uPixels; // pixels per metre
  uniform vec4 uQuiet; // the text on screen: middle and half its size, from -1 to 1
  varying float vLight;
  void main() {
    float height = 3.6;
    float y = mod(aSeed.y * height + uTime * (0.02 + 0.03 * aSeed.w), height);
    y -= (1.0 - uRise) * (1.2 + 2.0 * aSeed.w);
    float x = (aSeed.x - 0.5) * 9.0 + uX * 0.85 + 0.12 * sin(uTime * 0.3 + aSeed.w * 40.0);
    float size = 0.05 + 0.1 * aSeed.z * aSeed.z;
    vLight = smoothstep(0.16, 0.5, y) * smoothstep(height, height - 0.9, y) * (0.45 + 0.55 * aSeed.z);
    vLight *= 0.88 + 0.12 * sin(uTime * 2.0 + aSeed.w * 90.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(x, y, -0.55, 1.0);
    // They fade out before they drift behind the text
    vec2 outside = abs(gl_Position.xy / gl_Position.w - uQuiet.xy) - uQuiet.zw;
    vLight *= smoothstep(0.02, 0.14, max(outside.x, outside.y));
    gl_PointSize = size * 3.0 * uPixels;
  }
`

const farFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uGlow;
  varying float vLight;
  void main() {
    vec2 p = (gl_PointCoord - 0.5) * 3.0;
    float body = smoothstep(0.5, 0.42, length(p * vec2(1.3 + 0.35 * p.y, 1.0)));
    float light = body * (0.5 + 0.5 * smoothstep(-0.5, 0.5, p.y)) + 0.16 * exp(-dot(p, p) * 2.4) * smoothstep(1.5, 0.9, length(p));
    gl_FragColor = vec4(uColor * light * vLight * uGlow * 1.5, 1.0);
  }
`

function lanternShape() {
  const curve = new CatmullRomCurve3(OUTLINE.map(([x, y]) => new Vector3(x, y, 0)))
  return new LatheGeometry(curve.getPoints(26).map(({ x, y }) => new Vector2(Math.max(x, 0), y)), 36)
}

// Same "random" numbers on every visit
const random = (i) => {
  const x = Math.sin(i * 127.1 + 11.7) * 43758.5453
  return x - Math.floor(x)
}

/** Pushes the lantern under the cursor. The page sets the poke, this side answers it. */
function push(pokes, i, swing) {
  if (!pokes[i]) return
  pokes[i] = 0
  Object.assign(swing, { power: 0.42, time: 0, heat: 1 })
}

/** Tells the page that a lantern has arrived, so its name can appear, and lights him up. */
function report(pose, i, value) {
  pose.arrived[i] = value
}

function shine(pose, strength) {
  pose.lanternLight = strength
}

const slot = new Vector3()
const slotTop = new Vector3()
const held = new Vector3()
const top = new Vector3()

/**
 * Skills as paper lanterns. He lets go of the first one, then the others rise out of the dark behind the hills.
 * They hang where the page has its list items, so CSS decides the layout. "away" sends them up into the sky.
 */
export default function Lanterns({ pose }) {
  const group = useRef(null)
  const far = useRef(null)
  const swings = useRef(SKILLS.items.map(() => ({ power: 0, time: 0, heat: 0 })))
  const shape = useMemo(() => lanternShape(), [])
  const seeds = useMemo(() => new Float32Array(FAR * 4).map((_, i) => random(i)), [])
  const start = useMemo(() => new Float32Array(FAR * 3), [])
  const materials = useMemo(
    () =>
      SKILLS.items.map(() => ({
        lantern: {
          uFlame: { value: new Color('#fff2c2') },
          uPaper: { value: new Color('#ffbf57') },
          uTop: { value: new Color('#ef7d2f') },
          uInk: { value: new Color('#451505') },
          uLogo: { value: newLogo() },
          uGlow: { value: 1 },
        },
        halo: { uColor: { value: new Color('#ff9a3c') }, uGlow: { value: 1 } },
      })),
    [],
  )
  const farUniforms = useMemo(
    () => ({
      uColor: { value: new Color('#ffcf85') },
      uTime: { value: 0 },
      uRise: { value: 0 },
      uX: { value: 0 },
      uPixels: { value: 300 },
      uQuiet: { value: new Vector4() },
      uGlow: { value: 0 },
    }),
    [],
  )

  useEffect(() => {
    SKILLS.items.forEach(({ icon }, i) => {
      waitFor(drawLogo(materials[i].lantern.uLogo.value, icon))
    })
  }, [materials])

  useEffect(
    () => () => {
      shape.dispose()
      materials.forEach(({ lantern }) => lantern.uLogo.value.dispose())
    },
    [shape, materials],
  )

  useFrame(({ camera, clock, gl, size }, frameTime) => {
    const { skills, release, first, rise, away, x, hands, leftHand, places, pokes, still } = pose.current
    const delta = Math.min(frameTime, 0.1)
    const time = still ? 0 : clock.elapsedTime
    const isOut = away < 1 && (release > 0.15 || rise > 0) && places.lanterns.length > 0
    group.current.visible = isOut

    const gone = smoothstep(away, 0.2, 1)
    far.current.visible = rise > 0 && gone < 1
    const { uTime, uRise, uX, uGlow, uPixels, uQuiet } = far.current.material.uniforms
    uTime.value = time
    uRise.value = smoothstep(rise, 0, 1) + 1.5 * away
    uX.value = x
    uGlow.value = smoothstep(rise, 0, 0.5) * (1 - gone)
    const text = places.skills
    uQuiet.value.set(2 * text.x + text.width - 1, 1 - 2 * text.y - text.height, text.width, text.height)
    uPixels.value = (size.height * gl.getPixelRatio()) / (2 * TAN * (camera.position.z + 0.55))

    const inHand = smoothstep(release, 0.18, 0.42) * (skills > 0 || release >= 1 ? 1 : 0)
    shine(pose.current, inHand * (1 - smoothstep(away, 0, 0.7)))
    if (!isOut) {
      SKILLS.items.forEach((_, i) => report(pose.current, i, 0))
      return
    }

    camera.updateMatrixWorld()
    placeOnScreen(top, 0.5, 0, DEPTH, camera)
    // Between both hands at first, on his left palm when he lifts it
    const lifted = smoothstep(release, 0.42, 0.6)
    held.copy(hands).lerp(leftHand, lifted)
    held.x += 0.1 * lifted
    held.y += 0.13
    held.z += 0.07

    group.current.children.forEach((lantern, i) => {
      const place = places.lanterns[i]
      const swing = swings.current[i]
      if (!place) return
      placeOnScreen(slot, place.x + place.width / 2, place.y + place.height / 2, DEPTH, camera)
      placeOnScreen(slotTop, place.x + place.width / 2, place.y, DEPTH, camera)
      const height = 2 * (slotTop.y - slot.y) * 0.92
      const own = random(i + 3)

      const count = SKILLS.items.length - 1
      const t = i === 0 ? first : clamp((rise - (STAGGER * (i - 1)) / count) / (1 - STAGGER), 0, 1)
      const settle = smoothstep(t, 0, 1)
      if (i === 0) {
        // Down to its row first, then sideways, so it doesn't cross the heading
        lantern.position.lerpVectors(held, slot, settle)
        lantern.position.y = lerp(held.y, slot.y, smoothstep(t, 0, portrait.matches ? 1 : 0.5))
        lantern.scale.setScalar(Math.max(lerp(HELD * inHand, height, settle), 1e-3))
      } else {
        // From far away: small and low behind the hills, then up and closer
        const sway = Math.sin(t * 7 + own * 6) * (1 - t)
        lantern.position.set(
          slot.x + (own - 0.35) * 0.9 * (1 - settle) + 0.16 * sway,
          lerp(0.12, slot.y, 1 - (1 - t) ** 2.2),
          lerp(-0.5, DEPTH, settle),
        )
        lantern.scale.setScalar(Math.max(height * lerp(0.1, 1, t ** 1.7), 1e-3) * smoothstep(t, 0, 0.08))
      }

      // Up and out of the picture, one after the other, while he walks on
      const leave = clamp(away * 1.35 - 0.35 * own, 0, 1) ** 1.6
      lantern.position.y += leave * (top.y - slot.y + height * 1.6)
      lantern.position.x -= away * 0.35 * (0.4 + own)

      push(pokes, i, swing)
      swing.time += delta
      swing.power = damp(swing.power, 0, 1.7, delta)
      swing.heat = damp(swing.heat, 0, 2.2, delta)
      const idle = still ? 0 : 1
      lantern.rotation.z =
        idle * (0.035 * Math.sin(time * 0.9 + own * 9) + swing.power * Math.sin(swing.time * 7.5) * 0.6)
      // The logo faces the camera, also at the edge of the picture
      const { x: cx, y: cy, z: cz } = camera.position
      const distance = cz - lantern.position.z
      lantern.rotation.x = Math.atan2(lantern.position.y - cy, distance)
      lantern.rotation.y =
        Math.atan2(cx - lantern.position.x, distance) +
        idle * 0.1 * Math.sin(time * 0.6 + own * 20) +
        (1 - settle) * (i && own - 0.5) * 2
      lantern.position.y += idle * settle * 0.05 * height * Math.sin(time * 1.1 + own * 12)

      const flicker = still ? 1 : 1 + 0.035 * Math.sin(time * 7 + own * 50) * Math.sin(time * 4.3 + own * 20)
      const glow = flicker * (1 + 0.22 * swing.heat) * (i === 0 ? 1 : lerp(0.75, 1, t))
      const [halo, paper] = lantern.children
      paper.material.uniforms.uGlow.value = glow
      halo.material.uniforms.uGlow.value = flicker * (0.9 + 1.3 * swing.heat)
      report(pose.current, i, smoothstep(t, 0.86, 1) * (1 - smoothstep(away, 0, 0.12)))
    })
  })

  return (
    <>
      <group ref={group} visible={false}>
        {SKILLS.items.map(({ name }, i) => (
          <group key={name}>
            <Halo uniforms={materials[i].halo} position-z={-0.45} />
            <mesh geometry={shape} frustumCulled={false}>
              <shaderMaterial
                uniforms={materials[i].lantern}
                vertexShader={lanternVertex}
                fragmentShader={lanternFragment}
                side={DoubleSide}
              />
            </mesh>
          </group>
        ))}
      </group>
      <points ref={far} frustumCulled={false} visible={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[start, 3]} />
          <bufferAttribute attach="attributes-aSeed" args={[seeds, 4]} />
        </bufferGeometry>
        <shaderMaterial
          uniforms={farUniforms}
          vertexShader={farVertex}
          fragmentShader={farFragment}
          blending={AdditiveBlending}
          transparent
          depthWrite={false}
        />
      </points>
    </>
  )
}
