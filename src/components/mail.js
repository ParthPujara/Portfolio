import gsap from 'gsap'

const WIND_UP = 0.4 // part of the Throw clip where his arm is all the way back
const RELEASE = 0.47 // part of the Throw clip where he lets go

/** Where the letter is after the visitor presses send. The 3D scene reads these values every frame. */
export const newMail = () => ({
  toss: 1, // position in the Throw clip, 1 = he has thrown and is listening
  open: 1, // 0 = plane in his hand, 1 = letter lies open
  ink: 1, // 1 = the form is written on the paper
  fold: 0, // 1 = the open letter is folded into a plane
  back: 0, // 1 = the plane has flown back to his hand
  launch: 0, // 1 = the plane has disappeared into the sky
  cheer: 0, // 1 = he waves
  star: 0, // 1 = the letter shines as a star
  flash: 0, // the moment the star lights up
})

/** Plays a timeline and resolves when it is done. "still" (reduced motion) jumps to its end. */
function play(timeline, still) {
  if (still) timeline.progress(1)
  return timeline.then()
}

/** The letter folds into a plane and flies back to his raised hand. */
export function foldUp(mail, still) {
  const timeline = gsap
    .timeline()
    .to(mail, { ink: 0, duration: 0.25, ease: 'power1.out' })
    .to(mail, { fold: 1, duration: 1.1, ease: 'sine.inOut' }, 0.25)
    .to(mail, { toss: WIND_UP, duration: 0.8, ease: 'sine.inOut' }, 1.15)
    .to(mail, { back: 1, duration: 0.95, ease: 'sine.inOut' }, 1.25)
  return play(timeline, still)
}

/** He throws the plane into the sky, where it lights up as a star. */
export async function launch(mail, still) {
  const timeline = gsap
    .timeline()
    .to(mail, { toss: 0.8, duration: 0.55, ease: 'power2.out' }, 0.1)
    .to(mail, { launch: 1, duration: 2.1, ease: 'sine.inOut' }, 0.12)
    .to(mail, { cheer: 1, duration: 0.35, ease: 'sine.inOut' }, 0.75)
  await play(timeline, still)
  mail.star = 1
  if (!still) gsap.fromTo(mail, { flash: 1 }, { flash: 0, duration: 1.2, ease: 'power2.out' })
}

/** He throws the plane at the visitor again and it opens. "from" = 0 takes a new sheet out of his backpack. */
export function openAgain(mail, still, from = WIND_UP) {
  Object.assign(mail, { toss: from, open: 0, fold: 0, back: 0, launch: 0 })
  const throwing = (1 - from) * 1.6
  const timeline = gsap
    .timeline()
    .to(mail, { cheer: 0, duration: 0.3, ease: 'sine.inOut' }, 0)
    .to(mail, { toss: 1, duration: throwing, ease: 'none' }, 0)
    .to(mail, { open: 1, duration: 1.5, ease: 'sine.inOut' }, throwing * ((RELEASE - from) / (1 - from)))
    .to(mail, { ink: 1, duration: 0.35, ease: 'power1.out' })
  return play(timeline, still)
}
