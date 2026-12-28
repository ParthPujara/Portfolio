import { AdditiveBlending } from 'three'

const vertexShader = /* glsl */ `
  varying vec2 vPos;
  void main() {
    vPos = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform float uGlow;
  varying vec2 vPos;
  void main() {
    float d = length(vPos * vec2(1.0, 0.94)) * 3.2;
    gl_FragColor = vec4(uColor * uGlow * 0.34 * exp(-d * d * 3.2) * smoothstep(1.0, 0.6, d), 1.0);
  }
`

/** Soft light around a lantern or a bulb. Uniforms: uColor and uGlow. */
export default function Halo({ uniforms, size = 3.2, ...props }) {
  return (
    <mesh frustumCulled={false} renderOrder={1} {...props}>
      <planeGeometry args={[size, size]} />
      <shaderMaterial
        uniforms={uniforms}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        blending={AdditiveBlending}
        transparent
        depthWrite={false}
      />
    </mesh>
  )
}
