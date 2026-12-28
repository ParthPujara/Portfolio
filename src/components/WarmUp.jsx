import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { allTasks, markReady, notForever } from './loading.js'
import { measureShare } from './quality.js'

const FRAMES = 6 // drawn behind the loading screen, because the first ones are always slow

/** Draws the lamps, lanterns and everything else that is still hidden once, so it is on the graphics chip before it is needed. */
function drawEverything(gl, scene, camera) {
  const hidden = []
  const culled = []
  scene.traverse((object) => {
    if (!object.visible) hidden.push(object)
    if (object.frustumCulled) culled.push(object)
  })
  hidden.forEach((object) => (object.visible = true))
  culled.forEach((object) => (object.frustumCulled = false))
  gl.render(scene, camera)
  hidden.forEach((object) => (object.visible = false))
  culled.forEach((object) => (object.frustumCulled = true))
}

/**
 * Prepares the whole journey while the loading screen is up. Otherwise every new thing would stop the scroll for a moment.
 * Must stay the last child of the scene. onPrepared: the scene can start to run. onReady: it runs smoothly.
 */
export default function WarmUp({ pose, onPrepared, onReady }) {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const camera = useThree((state) => state.camera)
  const frames = useRef(0)

  useEffect(() => {
    let isGone = false
    const prepare = async () => {
      await allTasks()
      markReady('logos')
      await notForever(gl.compileAsync(scene, camera)) // some phones never say that they are finished
      if (isGone) return
      markReady('shaders')
      drawEverything(gl, scene, camera)
      markReady('pictures')
      onPrepared()
    }
    prepare().catch((error) => {
      console.error('Not everything was prepared:', error)
      if (!isGone) onPrepared()
    })
    return () => {
      isGone = true
    }
  }, [gl, scene, camera, onPrepared])

  useFrame(() => {
    frames.current += 1
    if (frames.current === FRAMES - 2) Object.assign(pose.current.quality, { share: measureShare(gl, scene, camera) })
    if (frames.current === FRAMES) onReady()
  })

  return null
}
