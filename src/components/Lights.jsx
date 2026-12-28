import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { MathUtils } from 'three'

// Warm front light plus blue and purple rim lights, like the reference image
const SKY = 2.2
const FRONT = 3
const BLUE = 5
const PURPLE = 3.5

/** The bulbs light him in the hero, the night gets darker for his torch, and the lanterns light him from the side. */
export default function Lights({ pose }) {
  const sky = useRef(null)
  const front = useRef(null)
  const blue = useRef(null)
  const purple = useRef(null)
  const warm = useRef(null)

  useFrame(({ clock }) => {
    const { dark, x, hands, first, lanternLight, lamp, lampLight, street, still } = pose.current
    sky.current.intensity = SKY * (1 - 0.6 * dark)
    front.current.intensity = FRONT * (1 - 0.72 * dark)
    blue.current.intensity = BLUE * (1 - 0.25 * dark)
    purple.current.intensity = PURPLE * (1 - 0.25 * dark)

    // Bulbs, street lamps and lanterns never burn at the same time, so one light is enough for all of them
    if (lampLight > 0) {
      warm.current.intensity = 5.5 * lampLight
      warm.current.position.copy(lamp)
      return
    }

    if (street.light > 0) {
      warm.current.intensity = 6 * street.light
      warm.current.position.copy(street.position)
      return
    }

    // First the lantern in his hands, then all of them beside him
    const flicker = still ? 1 : 1 + 0.06 * Math.sin(clock.elapsedTime * 9) * Math.sin(clock.elapsedTime * 5.3)
    warm.current.intensity = lanternLight * MathUtils.lerp(1.1, 3.2, first) * flicker
    warm.current.position.set(
      MathUtils.lerp(hands.x, x + 1.1, first),
      MathUtils.lerp(hands.y + 0.15, 1.45, first),
      MathUtils.lerp(hands.z + 0.22, 0.9, first),
    )
  })

  return (
    <>
      <hemisphereLight ref={sky} args={['#cfdcff', '#2a3466', SKY]} />
      <directionalLight ref={front} color="#fff0e6" intensity={FRONT} position={[1.2, 1.7, 4]} />
      <directionalLight ref={blue} color="#4a7bff" intensity={BLUE} position={[-3, 1.1, -3]} />
      <directionalLight ref={purple} color="#b08cff" intensity={PURPLE} position={[3, 1.1, -2.5]} />
      <pointLight ref={warm} color="#ff9f45" intensity={0} distance={5} decay={1.6} />
    </>
  )
}
