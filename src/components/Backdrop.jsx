import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, Vector2 } from 'three'
import { TAN } from './lens.js'

const DEPTH = -0.6

const vertexShader = /* glsl */ `
  varying vec2 vPos;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vPos = world.xy;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

// Night sky with a line of blue light on the horizon and a darker floor below it
const horizonShader = /* glsl */ `
  uniform vec3 uNight;
  uniform vec3 uGlow;
  uniform vec3 uLine;
  uniform vec3 uWarm;
  uniform vec2 uLedge; // x = height of the frame's lower edge, y = brightness
  uniform vec2 uWorld; // x = where he is on the path, y = how far the mountains and stars are out
  uniform vec2 uMood; // x = darkness while he uses his torch, y = warm light of the lanterns
  varying vec2 vPos;
  float noise(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float hash(float n) { return fract(sin(n * 91.345) * 47453.5453); }
  // Straight lines between random heights: low-poly mountains
  float peaks(float u) { return mix(hash(floor(u)), hash(floor(u) + 1.0), fract(u)); }
  float ridge(float u, float y, float height, float soft) {
    float top = height * (0.35 + 0.5 * peaks(u) + 0.25 * peaks(u * 2.7 + 7.0));
    return smoothstep(-1.0, 1.0, (top - y) / soft);
  }
  float bell(float v) { return exp(-v * v); }
  // This runs for every pixel of the screen, so each part is skipped where it can't be seen
  void main() {
    float y = vPos.y;
    float up = max(y, 0.0);
    float x = vPos.x - uWorld.x; // the light follows him
    float side = bell(x / 2.6);
    float beside = 0.35 + 0.65 * side;
    float lit = 1.0 - 0.72 * uMood.x;
    float glow = y > 0.0 ? 0.62 * exp(-up / 0.16) + 0.16 * exp(-up / 0.75) : 0.30 * exp(y / 0.28);
    vec3 color = uNight + uGlow * glow * beside * lit;

    // Stars and two mountain ranges. They move slower than he does, and rise next to him first.
    float soft = fwidth(y);
    if (uWorld.y > 0.0 && y > 0.0) {
      float rise = smoothstep(0.0, 1.0, uWorld.y * 2.0 - abs(x) * 0.25);
      if (y > 1.2) {
        vec2 sky = vec2(x + uWorld.x * 0.08, y) * 2.6;
        vec2 cell = floor(sky);
        vec2 star = cell + 0.2 + 0.6 * vec2(noise(cell), noise(cell + 31.7));
        float size = noise(cell + 5.3);
        color += uLine * size * size * size * smoothstep(1.2, 2.1, y) * 0.7 * rise * bell(length(sky - star) / 0.016);
      }
      if (y < 1.06) {
        vec3 mist = uGlow * (0.42 * exp(-y / 0.13) + 0.02) * beside * lit;
        color = mix(color, uNight * 1.7 + uGlow * 0.035 + mist, ridge(x * 0.95 + uWorld.x * 0.24, y, 0.95 * rise, soft) * rise);
        if (y < 0.52) color = mix(color, uNight * 0.55 + mist, ridge(x * 1.4 + uWorld.x * 0.7 + 40.0, y, 0.46 * rise, soft) * rise);
      }
    }
    if (abs(y) < 0.03) color += uLine * bell(y / 0.009) * side * (1.0 - 0.78 * uMood.x);
    // The lanterns shine on the floor and on the mist above it
    if (uMood.y > 0.0) color += uWarm * uMood.y * bell((x - 0.9) / 1.7) * (y > 0.0 ? 0.11 * exp(-y / 0.7) : 0.26 * exp(y / 0.2));
    if (uLedge.y > 0.0) color += uGlow * uLedge.y * 0.3 * exp(-max(y - uLedge.x, 0.0) / 0.26) * (0.3 + 0.7 * bell(x / 1.5));
    color += (noise(gl_FragCoord.xy) - 0.5) / 400.0; // hides colour banding
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`

const shadowShader = /* glsl */ `
  uniform vec3 uNight;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    gl_FragColor = vec4(uNight * 0.4, 0.75 * pow(max(1.0 - d, 0.0), 1.4));
    #include <colorspace_fragment>
  }
`

const shadowVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

export default function Backdrop({ pose }) {
  const sky = useRef(null)
  const shadow = useRef(null)
  const uniforms = useMemo(
    () => ({
      uNight: { value: new Color('#030a26') },
      uGlow: { value: new Color('#2450d8') },
      uLine: { value: new Color('#7fa0ff') },
      uWarm: { value: new Color('#ff8a3a') },
      uLedge: { value: new Vector2() },
      uWorld: { value: new Vector2() },
      uMood: { value: new Vector2() },
    }),
    [],
  )

  // The backdrop travels with him. Light rises from behind the ledge while he holds it.
  useFrame(({ camera }) => {
    const frameBottom = camera.position.y - (camera.position.z - DEPTH) * TAN
    const { x, grip, world, dark, rise, away } = pose.current
    sky.current.position.x = x
    shadow.current.position.x = x
    sky.current.material.uniforms.uLedge.value.set(frameBottom, grip)
    sky.current.material.uniforms.uWorld.value.set(x, world)
    sky.current.material.uniforms.uMood.value.set(dark, rise * (1 - away))
  })

  return (
    <>
      <mesh ref={sky} position={[0, 3, DEPTH]}>
        <planeGeometry args={[24, 12]} />
        <shaderMaterial uniforms={uniforms} vertexShader={vertexShader} fragmentShader={horizonShader} />
      </mesh>
      {/* Soft shadow under the feet */}
      <mesh ref={shadow} position={[0, 0.002, 0.03]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.95, 0.7]} />
        <shaderMaterial
          uniforms={uniforms}
          vertexShader={shadowVertex}
          fragmentShader={shadowShader}
          transparent
          depthWrite={false}
        />
      </mesh>
    </>
  )
}
