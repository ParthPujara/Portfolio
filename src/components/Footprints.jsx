import { useImperativeHandle, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, Color, Matrix4 } from 'three'

const COUNT = 10
const LIFE = 2.6 // seconds until a print has faded

const vertexShader = /* glsl */ `
  attribute float aAge;
  varying float vAge;
  varying vec2 vPos;
  void main() {
    vAge = aAge;
    vPos = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`

// A glowing sole and one ring of light that runs outwards
const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  varying float vAge;
  varying vec2 vPos;
  void main() {
    if (vAge >= 1.0) discard;
    float fade = (1.0 - vAge) * (1.0 - vAge);
    float sole = exp(-dot(vPos / vec2(0.13, 0.07), vPos / vec2(0.13, 0.07)));
    float radius = 0.12 + 0.24 * (1.0 - pow(1.0 - min(vAge * 2.2, 1.0), 2.0));
    float ring = exp(-pow((length(vPos) - radius) / 0.016, 2.0)) * max(1.0 - vAge * 2.2, 0.0);
    gl_FragColor = vec4(uColor * (sole * 0.8 + ring * 0.7) * fade, 1.0);
  }
`

/** Each step lights up the floor for a moment. Call ref.current.add(x, z) when a foot lands. */
export default function Footprints({ ref }) {
  const mesh = useRef(null)
  const next = useRef(0)
  const ages = useMemo(() => new Float32Array(COUNT).fill(1), [])
  const uniforms = useMemo(() => ({ uColor: { value: new Color('#5b86ff') } }), [])

  useImperativeHandle(ref, () => ({
    add(x, z) {
      mesh.current.setMatrixAt(next.current, new Matrix4().makeTranslation(x, -z, 0))
      mesh.current.instanceMatrix.needsUpdate = true
      mesh.current.geometry.attributes.aAge.array[next.current] = 0
      next.current = (next.current + 1) % COUNT
    },
  }))

  useFrame((_, delta) => {
    const { aAge } = mesh.current.geometry.attributes
    for (let i = 0; i < COUNT; i++) aAge.array[i] = Math.min(1, aAge.array[i] + delta / LIFE)
    aAge.needsUpdate = true
  })

  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, COUNT]}
      position-y={0.004}
      rotation-x={-Math.PI / 2}
      frustumCulled={false}
    >
      <planeGeometry args={[0.8, 0.8]}>
        <instancedBufferAttribute attach="attributes-aAge" args={[ages, 1]} />
      </planeGeometry>
      <shaderMaterial
        uniforms={uniforms}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        blending={AdditiveBlending}
        transparent
        depthWrite={false}
      />
    </instancedMesh>
  )
}
