import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { LEDGE, TAN } from './lens.js'

/** Stays glued to the bottom of the frame while he holds it, then drops out of view when he lets go. */
export default function Ledge({ pose }) {
  const group = useRef(null)

  useFrame(({ camera }) => {
    const { grip } = pose.current
    const frameBottom = camera.position.y - (camera.position.z - LEDGE.depth) * TAN
    group.current.position.y = frameBottom + LEDGE.visible - (1 - grip) * 0.3
    group.current.visible = grip > 0.01
  })

  return (
    <group ref={group}>
      <mesh position={[0, -0.25, LEDGE.depth]}>
        <boxGeometry args={[30, 0.5, 0.05]} />
        <meshBasicMaterial color="#071447" />
      </mesh>
      {/* Lit top edge, the same light as the horizon line */}
      <mesh position={[0, -0.002, LEDGE.depth + 0.0255]}>
        <boxGeometry args={[30, 0.005, 0.001]} />
        <meshBasicMaterial color="#7fa0ff" />
      </mesh>
    </group>
  )
}
