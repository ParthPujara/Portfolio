import { useCallback, useRef, useState } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import { Vector3 } from 'three'
import { LINKS, SCENE_LABEL, SKILLS } from '../content.js'
import About from './About.jsx'
import Contact from './Contact.jsx'
import Experience from './Experience.jsx'
import Hero from './Hero.jsx'
import Scene from './Scene.jsx'
import SceneBoundary from './SceneBoundary.jsx'
import Skills from './Skills.jsx'
import { portrait } from './lens.js'
import { closeLoadingScreen } from './loading.js'
import { newMail } from './mail.js'
import { LIGHTS, STOPS, besideLamp, flicker } from './road.js'
import { hairTop } from './shots.js'
import { LENGTH, START, STILLS, tellStory } from './story.js'

gsap.registerPlugin(ScrollTrigger, useGSAP)

const CURTAIN = 380 // milliseconds until the loading screen lets him through. Same delay as .is-arriving in index.css

const newPlace = () => ({ x: 0.06, y: 0.35, width: 0.36, height: 0.4 })

/** What scroll, page and scene tell each other. Plain values, so nothing has to render again. */
const newPose = () => ({
  ...START,
  still: false, // reduced motion
  isOpen: false, // true = the loading screen is open
  quality: { share: 1 }, // how sharp the picture is, see quality.js
  mail: newMail(), // what happens to the letter after sending, moved by mail.js
  reader: { reading: 0, nod: 0 }, // reading: 1 = someone is filling in the form, nod: jumps to 1 on every key

  // From the page to the scene. Places are parts of the screen, from 0 to 1
  pointer: { x: 0.5, y: 0.5, here: 0, active: 0 }, // active follows here slowly
  places: { about: newPlace(), letter: newPlace(), skills: newPlace(), lanterns: [], links: [], headline: newPlace() },
  starSpot: { x: 0.5, y: 0.14 },
  pokes: SKILLS.items.map(() => 0), // 1 = the cursor has just touched this lantern

  // Both ways. near = cursor or focus is on the link, held = pressed, on = was opened, drop: 1 = its bulb hangs there,
  // aside and low = how far the bulb is from its place, in screen heights
  links: LINKS.map(() => ({ near: 0, held: 0, on: 0, drop: 0, aside: 0, low: 0 })),

  // From the scene to the page
  beam: { x: 0.7, y: 0.5, angle: -90, spread: 12, target: { x: 0.3, y: 0.5 } }, // cone of the torch
  signs: STOPS.map(() => null), // where each lamp post is on the screen, from 0 to 1
  himX: 0.25, // where he is on the screen while he walks along the road
  arrived: SKILLS.items.map(() => 0), // 1 = this lantern hangs in its place

  // Inside the scene: his hands in the 3D world, in metres
  hand: new Vector3(), // fingers of his right hand
  fist: new Vector3(),
  leftHand: new Vector3(),
  leftFist: new Vector3(),
  hands: new Vector3(), // between both hands
  lanternLight: 0,
  lamp: new Vector3(), // where the light of the bulbs comes from
  lampLight: 0,
  street: { light: 0, position: new Vector3() }, // the street lamp above him
})

/** Every new style makes the browser work out the page again, so only write what has changed. */
const written = new WeakMap()
function write(element, name, value) {
  if (!written.has(element)) written.set(element, {})
  const values = written.get(element)
  if (values[name] === value) return
  values[name] = value
  element.style.setProperty(name, value)
}

/** One tall wrapper with a sticky stage. All sections share the stage, so the character can walk through them. */
export default function Journey() {
  const journey = useRef(null)
  const pose = useRef(null)
  if (pose.current === null) pose.current = newPose()
  const [isPlain, setIsPlain] = useState(false) // true = no WebGL, the page shows the content without the scene

  /** The loading screen goes. He pops up, but only when the page opens at the top. */
  const open = useCallback(() => {
    if (!closeLoadingScreen()) return
    journey.current.classList.toggle('is-arriving', window.scrollY === 0)
    setTimeout(() => {
      pose.current.isOpen = true
    }, CURTAIN)
  }, [])

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      const find = gsap.utils.selector(journey)
      const [stage] = find('.stage')
      const [aboutText] = find('.about')
      const [roadBox] = find('.experience')
      const signs = find('.job').map((item) => ({ item, roles: [...item.querySelectorAll('.job-role')] }))
      const [skillsBox] = find('.skills')
      const [contactBox] = find('.contact')
      const [letter] = find('.letter')
      const lanterns = find('.skill')
      const [headline] = find('.hero-title')
      const [linkBox] = find('.hero-links')
      const links = find('.hero-link')

      const [roadTitle, skillsTitle, contactTitle] = find('.experience-intro, .skills-intro, .contact-intro')
      const size = { width: 1, height: 1 } // of the stage. Asking the browser on every frame is slow

      // Scene and page have to match: places when the layout changes, everything else on every frame
      const measure = () => {
        const origin = stage.getBoundingClientRect()
        Object.assign(size, { width: origin.width, height: origin.height })
        const placeOf = (element) => {
          const { left, top, width, height } = element.getBoundingClientRect()
          return {
            x: (left - origin.left) / origin.width,
            y: (top - origin.top) / origin.height,
            width: width / origin.width,
            height: height / origin.height,
          }
        }
        pose.current.places = {
          about: placeOf(aboutText),
          letter: placeOf(letter),
          skills: placeOf(skillsBox),
          lanterns: lanterns.map((item) => placeOf(item.firstElementChild)),
          links: links.map((item) => placeOf(item.querySelector('.hero-bulb'))),
          headline: placeOf(headline),
        }
        // The texts of the road: room between two lamps
        const { rest, room, under } = besideLamp(origin.width / origin.height)
        roadBox.style.setProperty('--rest', `${Math.round(rest * origin.width)}px`)
        roadBox.style.setProperty('--room', `${Math.round(room * origin.width)}px`)
        roadBox.style.setProperty('--under', `${Math.round(under * origin.height)}px`)
        // The new star: between him and the letter, or in the top corner on portrait screens
        pose.current.starSpot = portrait.matches ? { x: 0.84, y: 0.085 } : { x: 0.53, y: 0.17 }
      }
      // His hair wipes the headline away on his way up
      const paintHeadline = () => {
        const { zoom, places } = pose.current
        const aspect = size.width / size.height
        const { y } = places.headline
        const tooLow = Math.max(0, hairTop(aspect, 1) - y) // on very narrow screens he ends below the first line
        const hair = hairTop(aspect, zoom) - tooLow * zoom
        write(headline, '--hair', `${((hair - y) * size.height).toFixed(1)}px`)
        headline.classList.toggle('is-away', hair <= y)
      }
      // Every text moves with its lamp post. He walks past it and takes the light with him (--him)
      const paintRoad = () => {
        const { road, roadTitle: title, lamps, x, himX, signs: posts } = pose.current
        write(roadTitle, '--reveal', title)
        roadBox.classList.toggle('is-away', road === 0)
        if (road === 0) return
        const { width } = size
        signs.forEach(({ item, roles }, lamp) => {
          const post = posts[lamp]
          const near = 1 - gsap.utils.clamp(0, 1, (Math.abs(x - STOPS[lamp]) - 1) / 0.8)
          write(item, '--near', (near * Math.min(1, road * 1.5 - 0.5)).toFixed(3))
          if (post !== null) {
            write(item, '--post', `${(post * width).toFixed(1)}px`)
            write(item, '--him', `${((himX - post) * width).toFixed(1)}px`)
          }
          const levels = LIGHTS.flatMap((light, i) => (light.lamp === lamp ? flicker(lamps - i) : []))
          write(item, '--lit', levels[0].toFixed(3))
          roles.forEach((role, i) => write(role, '--lit', levels[i].toFixed(3)))
        })
      }
      const paint = () => {
        const { beam, light, lit, sweep, rise, away, arrived, ink, mail, pointer, places } = pose.current
        write(aboutText, '--tip-x', `${((beam.x - places.about.x) * size.width).toFixed(1)}px`)
        write(aboutText, '--tip-y', `${((beam.y - places.about.y) * size.height).toFixed(1)}px`)
        write(aboutText, '--aim', `${beam.angle.toFixed(2)}deg`)
        write(aboutText, '--spread', `${beam.spread.toFixed(2)}deg`)
        write(aboutText, '--light', light)
        write(aboutText, '--lit', lit)
        write(aboutText, '--seen', Math.min(1, sweep / 0.75))
        aboutText.classList.toggle('is-away', light === 0 && lit === 0)
        paintHeadline()
        paintRoad()
        write(skillsTitle, '--reveal', pose.current.skillsTitle)
        write(skillsBox, '--shown', rise * (1 - away)) // only used without WebGL
        skillsBox.classList.toggle('is-away', pose.current.skillsTitle === 0 && rise * (1 - away) === 0)
        lanterns.forEach((item, i) => write(item, '--arrived', arrived[i].toFixed(3)))

        links.forEach((item, i) => {
          const { drop, aside, low } = pose.current.links[i]
          write(item, '--drop', drop.toFixed(3))
          write(item, '--aside', `${(aside * size.height).toFixed(1)}px`)
          write(item, '--low', `${(low * size.height).toFixed(1)}px`)
        })
        write(linkBox, '--hang', pose.current.hang) // only used without WebGL
        linkBox.classList.toggle('is-up', pose.current.hang < 0.5)

        const isOpen = Math.min(pose.current.letter, mail.open) > 0.9995 && mail.fold === 0 && mail.launch === 0
        letter.classList.toggle('is-open', isOpen)
        write(letter, '--ink', Math.min(ink, mail.ink))
        write(letter.parentElement, '--near', ink)
        write(contactTitle, '--reveal', pose.current.contactTitle)
        contactBox.classList.toggle('is-away', pose.current.contactTitle === 0 && ink === 0)

        pointer.active += (pointer.here - pointer.active) * 0.08
      }
      const resize = new ResizeObserver(measure)
      // The whole sections too: a heading that wraps differently moves things without changing their size
      for (const element of [stage, aboutText, skillsBox, contactBox, letter]) resize.observe(element)
      gsap.ticker.add(paint)
      measure()

      // He looks at the cursor. Fingers only scroll, so touch doesn't count
      const move = ({ clientX, clientY, pointerType }) => {
        if (pointerType === 'touch') return
        const { left, top, width, height } = stage.getBoundingClientRect()
        Object.assign(pose.current.pointer, { x: (clientX - left) / width, y: (clientY - top) / height, here: 1 })
      }
      const leave = () => {
        pose.current.pointer.here = 0
      }
      window.addEventListener('pointermove', move)
      document.documentElement.addEventListener('pointerleave', leave)

      const range = { trigger: journey.current, start: 'top top', end: 'bottom bottom' }

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const timeline = gsap.timeline({ defaults: { ease: 'none' }, scrollTrigger: { ...range, scrub: 0.6 } })
        tellStory(timeline, pose.current)

        // Jump to the current scroll position before the first paint
        timeline.scrollTrigger.refresh()
      })

      mm.add('(prefers-reduced-motion: reduce)', () => {
        let shown = null
        const show = (still) => {
          if (still === shown) return
          shown = still
          Object.assign(pose.current, still.pose)
        }
        const update = ({ progress }) => show(STILLS.findLast(({ from }) => progress * LENGTH >= from))

        pose.current.still = true
        update(ScrollTrigger.create({ ...range, onUpdate: update, onRefresh: update }))
        return () => {
          pose.current.still = false
          show(STILLS[0])
        }
      })

      paint() // before the first picture, so nothing flashes up when the page opens further down

      return () => {
        resize.disconnect()
        gsap.ticker.remove(paint)
        window.removeEventListener('pointermove', move)
        document.documentElement.removeEventListener('pointerleave', leave)
      }
    },
    { scope: journey },
  )

  return (
    <div ref={journey} className={isPlain ? 'journey is-plain' : 'journey'} style={{ '--length': LENGTH }}>
      <div className="stage">
        <SceneBoundary
          onFail={() => {
            setIsPlain(true)
            open()
          }}
        >
          <Scene pose={pose} label={SCENE_LABEL} onReady={open} />
        </SceneBoundary>
        <Hero pose={pose} />
        <About />
        <Experience />
        <Skills pose={pose} />
        <Contact pose={pose} />
      </div>
    </div>
  )
}
