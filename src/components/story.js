/**
 * The story of the page: in every section he has another light. Scroll position is the time on this timeline.
 * 1 unit = 150svh of scrolling, see .journey in index.css. The 3D scene reads the pose on every frame.
 */

import { EXPERIENCE } from '../content.js'
import { LIGHTS, STOPS } from './road.js'

const WALK = { duration: 1.2, ease: 'sine.inOut' }

// At a street lamp: he reaches for the cord, pulls it and points at the text. All in units of scrolling
const LEG = 0.72 // from lamp to lamp
const PULL = 0.42
const HOLD = 0.28 // time to read
const AGAIN = 0.12 // his hand goes back to the cord for the next light
const GRAB = 14 / 48 // parts of the "Pull" clip: his hand is at the cord, the lamp switches on, he lets go
const CLICK = 23 / 48
const LET_GO = 25 / 48
const stopLength = ({ roles }) => 0.04 + PULL + HOLD + (roles.length - 1) * (AGAIN + PULL * (1 - GRAB) + HOLD)
const ROAD = WALK.duration + EXPERIENCE.jobs.reduce((sum, job) => sum + stopLength(job) + LEG, -LEG)

// Where each section begins
const AT = { hero: 0, about: 1, experience: 3.8 }
AT.skills = AT.experience + ROAD
AT.contact = AT.skills + 2.9
export const LENGTH = AT.contact + 2.5

// Where he stops on the path, in metres. He always walks on to the right
const ABOUT_X = 3.2
const SKILLS_X = STOPS.at(-1) + 3.2
const CONTACT_X = SKILLS_X + 3.6

export const START = {
  zoom: 0, // 0 = face at the bottom edge, 1 = full body
  grip: 1, // 1 = holding the edge, 0 = let go
  wave: 1, // 1 = waving, 0 = standing
  hang: 1, // 1 = the light bulbs with the links hang in the picture, 0 = pulled up
  x: 0, // where he is on the path, in metres. He walks whenever this changes
  world: 0, // 0 = empty night, 1 = mountains and stars are out
  beside: 0, // 0 = he stands in the centre, 1 = he stands on one side and leaves room for the text
  side: 1, // which side: 1 = right, -1 = left

  // About: his torch
  about: 0, // 1 = he is busy with the torch
  dark: 0, // 1 = the night is darker
  torch: 0, // 0 = in his backpack, 1 = in his hand
  light: 0, // 1 = switched on
  lit: 0, // 1 = text that the light has passed stays readable
  sweep: 0, // how far the light has moved over the text

  // Experience: street lamps along the road
  road: 0, // 1 = the camera shows the road
  roadTitle: 0, // 1 = the heading is written out
  job: 0, // 1 = he is busy with a lamp
  pull: 0, // how far he is in pulling the cord
  tug: 0, // 1 = the cord is in his hand
  lamps: 0, // how many lights are on

  // Skills: his lanterns
  skills: 0, // 1 = he is busy with the lanterns
  skillsTitle: 0,
  release: 0, // how far he is in letting go of the first one
  first: 0, // way of the first lantern from his hand to its place
  rise: 0, // way of all the others from behind the hills
  away: 0, // 1 = all of them have flown off

  // Contact: his letter
  contact: 0, // 1 = he throws the letter and waits for it
  contactTitle: 0,
  closer: 0, // 1 = the camera leaves room for the letter
  toss: 0, // how far he is in the throw
  letter: 0, // 0 = paper plane in his hand, 1 = open letter
  ink: 0, // 1 = the form is written on the letter
}

/** The bulbs go up first. Then the camera pulls back, and his hair wipes the headline away. */
function hero(timeline, pose) {
  timeline
    .to(pose, { hang: 0, duration: 0.16 }, 'hero+=0.05')
    .to(pose, { grip: 0, duration: 0.16, ease: 'sine.inOut' }, 'hero+=0.02')
    .to(pose, { zoom: 1, duration: 0.75, ease: 'sine.inOut' }, 'hero+=0.1')
    .to(pose, { wave: 0, duration: 0.25, ease: 'sine.inOut' }, 'hero+=0.5')
}

/** He walks to the right into the dark, takes out his torch and shows the text. */
function about(timeline, pose) {
  timeline
    .to(pose, { x: ABOUT_X, beside: 1, ...WALK }, 'about')
    .to(pose, { world: 1, duration: 0.8, ease: 'sine.out' }, 'about+=0.02')
    .to(pose, { dark: 1, duration: 0.7, ease: 'sine.inOut' }, 'about+=0.5')
    .to(pose, { about: 1, duration: 0.04 }, 'about+=1.16')
    .to(pose, { torch: 1, duration: 0.34 }, 'about+=1.2')
    // It flickers once
    .to(pose, { light: 1, duration: 0.012 }, 'about+=1.55')
    .to(pose, { light: 0.15, duration: 0.012 }, 'about+=1.575')
    .to(pose, { light: 1, duration: 0.02 }, 'about+=1.6')
    .set(pose, { lit: 1 }, 'about+=1.6')
    .to(pose, { sweep: 1, duration: 0.62 }, 'about+=1.6')
    // Light off, torch away
    .to(pose, { light: 0, duration: 0.02 }, 'experience-=0.24')
    .to(pose, { lit: 0, duration: 0.07 }, 'experience-=0.24')
    .to(pose, { torch: 0, duration: 0.24 }, 'experience-=0.22')
    .to(pose, { about: 0, duration: 0.03 }, 'experience')
}

/** He walks along a dark road, from the oldest job to today, and switches on the street lamp of each one. */
function experience(timeline, pose) {
  timeline
    .to(pose, { x: STOPS[0], side: -1, road: 1, ...WALK }, 'experience')
    .to(pose, { roadTitle: 1, duration: 0.35 }, 'experience+=0.7')

  let time = AT.experience + WALK.duration
  EXPERIENCE.jobs.forEach(({ roles }, lamp) => {
    if (lamp > 0) {
      timeline
        .to(pose, { job: 0, duration: 0.1, ease: 'sine.inOut' }, time)
        .to(pose, { x: STOPS[lamp], duration: LEG, ease: 'sine.inOut' }, time)
        .set(pose, { pull: 0 }, time + 0.2)
      time += LEG
    }
    timeline.to(pose, { job: 1, duration: 0.04 }, time - 0.02)
    time += 0.04
    roles.forEach((_, role) => {
      const light = LIGHTS.findIndex((other) => other.lamp === lamp && other.role === role)
      let start = time // where the clip would have started from the beginning
      if (role > 0) {
        timeline.to(pose, { pull: GRAB, duration: AGAIN, ease: 'sine.inOut' }, time)
        start = time + AGAIN - PULL * GRAB
      }
      const from = role > 0 ? GRAB : 0
      timeline
        .to(pose, { pull: 1, duration: PULL * (1 - from) }, start + PULL * from)
        .to(pose, { tug: 1, duration: 0.01 }, start + PULL * GRAB)
        .to(pose, { lamps: light + 1, duration: 0.14 }, start + PULL * CLICK)
        .to(pose, { tug: 0, duration: 0.01 }, start + PULL * LET_GO)
      time = start + PULL + HOLD
    })
  })

  timeline
    .to(pose, { job: 0, duration: 0.1, ease: 'sine.inOut' }, 'skills')
    .to(pose, { road: 0, ...WALK }, 'skills')
    .to(pose, { dark: 0, duration: 0.8, ease: 'sine.inOut' }, 'skills+=0.2')
    .to(pose, { roadTitle: 0, duration: 0.3 }, 'skills')
}

/** He leaves the road, lets go of a lantern, and more of them rise from behind the hills. */
function skills(timeline, pose) {
  timeline
    .to(pose, { x: SKILLS_X, ...WALK }, 'skills')
    .to(pose, { skillsTitle: 1, duration: 0.35 }, 'skills+=0.65')
    .to(pose, { skills: 1, duration: 0.04 }, 'skills+=1.16')
    .to(pose, { release: 1, duration: 0.62 }, 'skills+=1.2')
    .to(pose, { first: 1, duration: 0.42 }, 'skills+=1.62')
    .to(pose, { rise: 1, duration: 0.62 }, 'skills+=1.62')
    .to(pose, { away: 1, duration: 0.7 }, 'contact-=0.08')
    .to(pose, { skills: 0, duration: 0.14, ease: 'sine.inOut' }, 'contact-=0.06')
    .to(pose, { skillsTitle: 0, duration: 0.35 }, 'contact')
}

/** He walks to the right and throws a paper plane, which opens into the letter. */
function contact(timeline, pose) {
  timeline
    .to(pose, { x: CONTACT_X, side: 1, ...WALK }, 'contact')
    .to(pose, { contactTitle: 1, duration: 0.35 }, 'contact+=0.65')
    .to(pose, { closer: 1, duration: 0.5, ease: 'sine.inOut' }, 'contact+=0.7')
    .to(pose, { contact: 1, duration: 0.06 }, 'contact+=1.13')
    .to(pose, { toss: 1, duration: 0.6 }, 'contact+=1.19')
    .to(pose, { letter: 1, duration: 0.52, ease: 'sine.inOut' }, 'contact+=1.47')
    .to(pose, { ink: 1, duration: 0.1 }, 'contact+=2.01')
}

export function tellStory(timeline, pose) {
  for (const [name, time] of Object.entries(AT)) timeline.addLabel(name, time)
  hero(timeline, pose)
  about(timeline, pose)
  experience(timeline, pose)
  skills(timeline, pose)
  contact(timeline, pose)
  timeline.set({}, {}, LENGTH) // hold, so there is time to read and write
}

// Reduced motion: no camera flight and no walking, just clear steps. "from" is a position on the timeline.
const STANDING = { ...START, zoom: 1, grip: 0, wave: 0, hang: 0 }
const ON_THE_WAY = { ...STANDING, world: 1, beside: 1 }
export const STILLS = [
  { from: 0, pose: START },
  { from: 0.45, pose: STANDING },
  {
    from: 1.6,
    pose: { ...ON_THE_WAY, x: ABOUT_X, about: 1, dark: 1, torch: 1, light: 1, lit: 1, sweep: 1 },
  },
  ...EXPERIENCE.jobs.map((_, lamp) => ({
    from: AT.experience + WALK.duration + EXPERIENCE.jobs.slice(0, lamp).reduce((sum, job) => sum + stopLength(job) + LEG, -0.4),
    pose: {
      ...ON_THE_WAY,
      x: STOPS[lamp],
      side: -1,
      dark: 1,
      road: 1,
      roadTitle: 1,
      job: 1,
      pull: 1,
      lamps: LIGHTS.findLastIndex((light) => light.lamp === lamp) + 1,
    },
  })),
  {
    from: AT.skills + 0.4,
    pose: { ...ON_THE_WAY, x: SKILLS_X, side: -1, skills: 1, skillsTitle: 1, release: 1, first: 1, rise: 1 },
  },
  {
    from: AT.contact + 0.4,
    pose: { ...ON_THE_WAY, x: CONTACT_X, contact: 1, contactTitle: 1, closer: 1, toss: 1, letter: 1, ink: 1 },
  },
]
