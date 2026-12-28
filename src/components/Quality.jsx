import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { MIN_SHARE, pixelRatio } from './quality.js'

const SLOW = 1 / 45 // seconds per frame. Slower than this gets a coarser picture
const SAMPLE = 60 // frames
const PATIENCE = 2 // slow samples in a row, because changing the size of the picture takes a moment as well
const PAUSE = 15 // seconds until it tries again when fewer pixels did not help

const newWatch = () => ({ frames: -SAMPLE, time: 0, slow: 0, before: 0, lastShare: 1, blockedUntil: 0 })

/** Fewer pixels for a device that can't keep up. If that doesn't help, the pixels are not the problem and it goes back. */
function judge(watch, share, average, now) {
  if (watch.before > 0) {
    const helped = average < watch.before * 0.92
    watch.before = 0
    if (!helped) {
      watch.blockedUntil = now + PAUSE
      return watch.lastShare
    }
  }
  watch.slow = average > SLOW ? watch.slow + 1 : 0
  if (watch.slow < PATIENCE || now < watch.blockedUntil || share <= MIN_SHARE) return share
  Object.assign(watch, { slow: 0, before: average, lastShare: share })
  return Math.max(MIN_SHARE, share * 0.75)
}

/** Keeps the size of the picture. WarmUp.jsx picks the first one, this watches the frame rate afterwards. */
export default function Quality({ pose }) {
  const watch = useRef(newWatch())

  useFrame(({ clock, setDpr, size, viewport }, delta) => {
    const { quality } = pose.current
    // Checked on every frame, because <Canvas> goes back to its own value whenever it renders
    const ratio = pixelRatio(size, quality.share)
    if (Math.abs(viewport.dpr - ratio) > 0.005) setDpr(ratio)

    const state = watch.current
    if (!pose.current.isOpen || delta > 0.25) return // still loading, or the tab was in the background
    state.frames += 1
    if (state.frames <= 0) return // the first frames don't count
    state.time += delta
    if (state.frames < SAMPLE) return
    const share = judge(state, quality.share, state.time / state.frames, clock.elapsedTime)
    Object.assign(state, { frames: share === quality.share ? 0 : -10, time: 0 })
    Object.assign(quality, { share })
  })

  return null
}
