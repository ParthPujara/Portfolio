import { Suspense, useCallback, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import Backdrop from './Backdrop.jsx'
import Bulbs from './Bulbs.jsx'
import CameraRig from './CameraRig.jsx'
import { FOV } from './lens.js'
import Character from './Character.jsx'
import Lanterns from './Lanterns.jsx'
import Ledge from './Ledge.jsx'
import Lights from './Lights.jsx'
import PaperPlane from './PaperPlane.jsx'
import { needsSmoothing } from './quality.js'
import Quality from './Quality.jsx'
import StreetLamps from './StreetLamps.jsx'
import Torch from './Torch.jsx'
import WarmUp from './WarmUp.jsx'

// The night covers everything, so there is nothing to mix with the page (alpha)
const GL = { alpha: false, antialias: needsSmoothing }
const CAMERA = { fov: FOV, near: 0.1, far: 30 }

/** onReady = everything is loaded and runs smoothly, so the loading screen can go. */
export default function Scene({ pose, label, onReady }) {
  const [isPrepared, setIsPrepared] = useState(false)
  const onPrepared = useCallback(() => setIsPrepared(true), [])

  return (
    <Canvas
      className="scene-canvas"
      flat // no tone mapping, keeps the model's own colors
      dpr={1} // see Quality.jsx
      gl={GL}
      frameloop={isPrepared ? 'always' : 'never'}
      onCreated={({ gl }) => {
        gl.debug.checkShaderErrors = import.meta.env.DEV // checking makes the browser wait for every shader
      }}
      camera={CAMERA}
      role="img"
      aria-label={label}
    >
      <Quality pose={pose} />
      <CameraRig pose={pose} />
      <Lights pose={pose} />
      <Backdrop pose={pose} />
      <Ledge pose={pose} />
      <Suspense fallback={null}>
        <Character pose={pose} />
        {/* After Character, because they follow his hands */}
        <Torch pose={pose} />
        <StreetLamps pose={pose} />
        <Lanterns pose={pose} />
        <PaperPlane pose={pose} />
        <Bulbs pose={pose} />
        <WarmUp pose={pose} onPrepared={onPrepared} onReady={onReady} />
      </Suspense>
    </Canvas>
  )
}
