import { useLayoutEffect, useRef } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import { Euler, LoopOnce, MathUtils, Quaternion, Vector3 } from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import Footprints from './Footprints.jsx'
import { findOnScreen, placeOnScreen } from './lens.js'
import useClips from './useClips.js'

/** index.html has already started the download, so that it runs next to the one of this script. */
class ModelLoader extends GLTFLoader {
  load(_, onLoad, onProgress, onError) {
    window.arrival.model.then((file) => this.parse(file, '', onLoad, onError)).catch(onError)
  }
}

const STRIDE = 1.055 // metres covered by one loop of Walk, so the feet don't slide
const MAX_CADENCE = 2.4 // loops per second, for very fast scrolling
const WALK_YAW = 1.32 // turned to the side, but still a little towards the viewer
const LANDINGS = { LeftFoot: 0.1, RightFoot: 0.6 } // when each foot is flat on the floor, as a part of the loop

// What he does at each stop: "take" is moved by scroll and ends on the first frame of "loop"
const ACTS = [
  { weight: 'about', take: 'TakeTorch', loop: 'Shine', position: ({ torch }) => torch },
  { weight: 'job', take: 'Pull', loop: 'Point', position: ({ pull }) => pull },
  { weight: 'skills', take: 'Release', loop: 'Point', position: ({ release }) => release },
  { weight: 'contact', take: 'Throw', loop: 'Listen', position: ({ toss, mail }) => toss * mail.toss },
]

const FINGERS = new Vector3(0, 0.12, 0) // from his wrist, in metres
const FIST = new Vector3(0, 0.075, 0)
const FACE = new Vector3(0, 0.25, 0) // from his neck to the middle of his face
const ARM_REST = 0.02 // angle of his arm in the Shine clip, in radians above the horizon
const spot = new Vector3()
const tilt = new Euler()
const tilted = new Quaternion()
const around = new Quaternion()
const FRONT = new Vector3(0, 0, 1)
const face = { x: 0.5, y: 0.5 }

const unpack = (loader) => loader.setMeshoptDecoder(MeshoptDecoder)

/**
 * He has a single material, so he is drawn in one go. The parts keep their own look in the vertices:
 * _surface = roughness and shine, colours are stored as square roots.
 */
function unpackLook(mesh) {
  if (!mesh.geometry.attributes._surface) return // a model straight from Blender has normal materials
  mesh.material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'attribute vec2 _surface;\nvarying vec2 vSurface;\nvoid main() {\n\tvSurface = _surface;')
      .replace('#include <color_vertex>', '#include <color_vertex>\n\tvColor.rgb *= vColor.rgb;')
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'varying vec2 vSurface;\nvoid main() {')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurface.x;')
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        material.specularColor *= vSurface.y;
        material.specularColorBlended *= vSurface.y;
        material.specularF90 = vSurface.y;`,
      )
  }
}

/** Moves a clip to a position between 0 and 1. */
function seek(action, position) {
  action.time = position * action.getClip().duration
}

/** The mixer skips bones that did not move, so remember the pose of the clip before turning a bone further. */
const newMemory = () => ({ clip: new Quaternion(), written: new Quaternion() })
function recall(bone, memory) {
  if (!bone.quaternion.equals(memory.written)) memory.clip.copy(bone.quaternion)
  return bone.quaternion.copy(memory.clip)
}

/** Turns his head on top of the current clip. */
function turnHead(head, memory, pitch, yaw) {
  recall(head, memory).multiply(tilted.setFromEuler(tilt.set(pitch, yaw, 0)))
  memory.written.copy(head.quaternion)
}

/** Lifts an arm on top of the current clip, seen from the front. */
function liftArm(arm, memory, angle) {
  recall(arm, memory)
  arm.parent.getWorldQuaternion(around)
  tilted.setFromAxisAngle(FRONT, angle)
  arm.quaternion.premultiply(around).premultiply(tilted).premultiply(around.invert())
  memory.written.copy(arm.quaternion)
}

/** Moves his attention between the visitor, the cursor, the torch light and the letter. Lets a nod fade out. */
function follow(state, goal, reader, delta) {
  state.yaw = MathUtils.damp(state.yaw, goal.yaw, 5, delta)
  state.pitch = MathUtils.damp(state.pitch, goal.pitch, 5, delta)
  state.nod = MathUtils.damp(state.nod, reader.nod, 16, delta)
  reader.nod = MathUtils.damp(reader.nod, 0, 9, delta)
}

function prepareOnce(action) {
  action.reset().setLoop(LoopOnce, 1)
  action.clampWhenFinished = true
  action.play()
}

/**
 * Clips in model.glb:
 * PeekIn  pops up from below the ledge (plays once, ends on the first frame of Peek)
 * Peek    holds the ledge with one hand, waves with the other
 * Wave    same wave, other arm relaxed
 * Idle    standing
 * Walk    in place, driven by how far he moves
 * TakeTorch, Pull, Release, Throw   what he does at each stop, driven by scroll. They start on the first frame of Idle
 * Shine, Point, Point, Listen       what he keeps doing after that
 * All loops except Walk have the same length, so they blend at any moment.
 */
export default function Character({ pose }) {
  const { scene, animations, nodes } = useLoader(ModelLoader, 'model', unpack)
  const { actions, mixer } = useClips(scene, animations)
  const arrival = useRef({ active: false })
  const body = useRef(null)
  const footprints = useRef(null)
  const walk = useRef({ x: null, weight: 0, direction: 1, loops: 0 })
  const settled = useRef(ACTS.map(() => 0)) // 0 = still in "take", 1 = in "loop"
  const head = useRef({ ...newMemory(), yaw: 0, pitch: 0, nod: 0 })
  const arm = useRef({ ...newMemory(), angle: 0 })

  const blend = () => {
    const { grip, contact, mail } = pose.current
    const { active } = arrival.current
    const wave = Math.max(pose.current.wave, contact * mail.cheer)
    const standing = (1 - grip) * (1 - walk.current.weight)
    actions.PeekIn.setEffectiveWeight(active ? grip : 0)
    actions.Peek.setEffectiveWeight(active ? 0 : grip)
    actions.Walk.setEffectiveWeight((1 - grip) * walk.current.weight)
    actions.Wave.setEffectiveWeight(standing * wave)
    let idle = 1
    const loops = {}
    ACTS.forEach(({ weight, take, loop }, i) => {
      const share = pose.current[weight]
      idle -= share
      actions[take].setEffectiveWeight(standing * (1 - wave) * share * (1 - settled.current[i]))
      loops[loop] = (loops[loop] ?? 0) + share * settled.current[i] // two stops can end in the same pose
    })
    for (const loop in loops) actions[loop].setEffectiveWeight(standing * (1 - wave) * loops[loop])
    actions.Idle.setEffectiveWeight(standing * (1 - wave) * Math.max(idle, 0))
  }

  /** Turns movement along the path into steps. He walks while you scroll and stops when you stop. */
  const updateWalk = (delta) => {
    const state = walk.current
    const { x, still } = pose.current
    const step = still || state.x === null ? 0 : x - state.x
    const moving = MathUtils.smoothstep(Math.abs(step) / delta, 0.03, 0.3)
    state.x = x
    if (step !== 0) state.direction = Math.sign(step)
    state.weight = still ? 0 : MathUtils.damp(state.weight, moving, 9, delta)

    const before = state.loops
    state.loops += Math.min(Math.abs(step) / STRIDE, MAX_CADENCE * delta)
    seek(actions.Walk, state.loops % 1)

    body.current.position.x = x
    const yaw = moving * state.direction * WALK_YAW
    body.current.rotation.y = still ? 0 : MathUtils.damp(body.current.rotation.y, yaw, 8, delta)

    if (state.weight < 0.4) return
    for (const [foot, landing] of Object.entries(LANDINGS)) {
      if (Math.floor(state.loops - landing) === Math.floor(before - landing)) continue
      nodes[foot].getWorldPosition(spot)
      footprints.current.add(spot.x + state.direction * 0.05, spot.z)
    }
  }

  /** Scroll or the mail animation moves him through what he does at a stop. After it he keeps the pose. */
  const updateActs = (delta) => {
    const { still } = pose.current
    ACTS.forEach(({ weight, take, loop, position }, i) => {
      const at = position(pose.current)
      const done = at > 0.98 ? 1 : 0
      seek(actions[take], Math.min(at, 0.9999))
      settled.current[i] = still ? done : MathUtils.damp(settled.current[i], done, 10, delta)
      if (!done && settled.current[i] < 0.01 && pose.current[weight] > 0) seek(actions[loop], 0) // its first frame is the end of "take"
    })
  }

  /** He looks at the cursor or at his torch light. While someone fills in the letter, he reads and nods along. */
  const updateHead = (delta, camera, aspect) => {
    const { reader, contact, mail, pointer, about, torch, light, grip, beam, still } = pose.current
    const free = still ? 0 : 1 - walk.current.weight
    const reading = reader.reading * contact * mail.ink
    const shining = about * light * MathUtils.smoothstep(torch, 0.6, 1)
    findOnScreen(nodes.Head.localToWorld(spot.copy(FACE)), camera, face)

    // Distances in screen heights, so it feels the same on every screen
    const goal = { yaw: 0, pitch: 0 }
    const look = (at, strength, yaw, pitch) => {
      const mix = strength * free
      goal.yaw = MathUtils.lerp(goal.yaw, MathUtils.clamp((at.x - face.x) * aspect * 0.75, -yaw, yaw), mix)
      goal.pitch = MathUtils.lerp(goal.pitch, MathUtils.clamp((at.y - face.y) * 0.6, -pitch, pitch), mix)
    }
    look(pointer, pointer.active * (grip > 0.5 ? 1 : 0.8), 0.5, 0.2)
    look(beam.target, shining, 0.22, 0.16)
    goal.yaw = MathUtils.lerp(goal.yaw, -0.3, reading * free)
    goal.pitch = MathUtils.lerp(goal.pitch, 0.1, reading * free)

    follow(head.current, goal, reader, delta)
    turnHead(nodes.Head, head.current, head.current.pitch + 0.13 * head.current.nod * reading, head.current.yaw)
  }

  /** His arm follows the light, his wrist (the torch) does the rest. */
  const updateArm = (delta, camera) => {
    const { about, torch, beam, still } = pose.current
    const holding = about * MathUtils.smoothstep(torch, 0.7, 1) * (1 - walk.current.weight)
    let angle = 0
    if (holding > 0) {
      nodes.RightArm.getWorldPosition(spot)
      const { x, y } = spot
      placeOnScreen(spot, beam.target.x, beam.target.y, 0.3, camera)
      angle = MathUtils.clamp(Math.atan2(spot.y - y, x - spot.x) - ARM_REST, -0.55, 0.85) * 0.8
    }
    const state = arm.current
    state.angle = still ? angle : MathUtils.damp(state.angle, angle, 8, delta)
    liftArm(nodes.RightArm, state, -state.angle * holding)
  }

  // A layout effect, so he is never drawn in the wrong pose before the pop starts
  useLayoutEffect(() => {
    // Bounds are measured once, while he is still below the frame, and would hide him later
    scene.traverse((node) => {
      if (!node.isSkinnedMesh) return
      node.frustumCulled = false
      unpackLook(node)
    })

    const loops = [actions.Peek, actions.Wave, actions.Idle, ...ACTS.map(({ loop }) => actions[loop])]
    const byHand = [actions.Walk, ...ACTS.map(({ take }) => actions[take])]
    loops.forEach((action) => action.reset().play())
    byHand.forEach((action) => action.reset().play().setEffectiveTimeScale(0))
    prepareOnce(actions.PeekIn)
    // Only pop up when the page opens on the hero, not when it reloads further down
    arrival.current.active = !pose.current.still && pose.current.grip > 0.99
    blend()

    const onFinished = () => {
      arrival.current.active = false
      loops.forEach((action) => action.reset())
    }
    mixer.addEventListener('finished', onFinished)
    return () => mixer.removeEventListener('finished', onFinished)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actions, mixer, pose, scene])

  useFrame(({ camera, size }, frameTime) => {
    const { isOpen: canStart, grip, wave, about, light, skills, job, pull, contact, mail, still } = pose.current
    const { hand, fist, hands, leftHand, leftFist } = pose.current
    const { MouthOpen: mouthOpen, MouthClosed: mouthClosed } = nodes
    const speed = still ? 0 : 1

    const delta = Math.min(frameTime, 0.1)

    updateWalk(delta)
    updateActs(delta)
    blend()
    actions.PeekIn.setEffectiveTimeScale(canStart ? speed : 0) // he waits below until the loading screen opens
    actions.Peek.setEffectiveTimeScale(speed)
    actions.Wave.setEffectiveTimeScale(speed)
    actions.Idle.setEffectiveTimeScale(speed)
    for (const { loop } of ACTS) actions[loop].setEffectiveTimeScale(speed)

    // Blending the clips would shrink the open mouth to a dot. Close it from top to bottom instead,
    // then swap to the closed smile. Runs after useClips has written this frame's pose.
    const pointing = job * MathUtils.smoothstep(pull, 0.55, 0.8)
    const talking = (about * light + pointing + skills + contact * mail.cheer) * (1 - walk.current.weight)
    const open = MathUtils.smoothstep(Math.max(wave, talking), 0.35, 0.8)
    const isOpen = open > 0.12
    const excited = 1 + 0.22 * grip // bigger smile while he peeks over the ledge
    if (isOpen) mouthOpen.scale.set(excited, open * excited, 1)
    else mouthOpen.scale.setScalar(0.01)
    mouthClosed.scale.setScalar(isOpen ? 0.01 : 1)

    camera.updateMatrixWorld()
    updateHead(delta, camera, size.width / size.height)
    updateArm(delta, camera)
    nodes.RightHand.localToWorld(hand.copy(FINGERS))
    nodes.RightHand.localToWorld(fist.copy(FIST))
    nodes.LeftHand.localToWorld(leftHand.copy(FINGERS))
    nodes.LeftHand.localToWorld(leftFist.copy(FIST))
    hands.addVectors(hand, leftHand).multiplyScalar(0.5)
  })

  return (
    <>
      <group ref={body}>
        <primitive object={scene} />
      </group>
      <Footprints ref={footprints} />
    </>
  )
}
