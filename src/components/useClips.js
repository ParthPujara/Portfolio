import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { AnimationMixer } from 'three'

/** All clips of a model by name. They move on every frame, before the component that uses them. */
export default function useClips(scene, animations) {
  const { mixer, actions } = useMemo(() => {
    const mixer = new AnimationMixer(scene)
    return { mixer, actions: Object.fromEntries(animations.map((clip) => [clip.name, mixer.clipAction(clip)])) }
  }, [scene, animations])

  useEffect(() => () => mixer.stopAllAction(), [mixer])
  useFrame((_, delta) => mixer.update(delta))
  return { mixer, actions }
}
