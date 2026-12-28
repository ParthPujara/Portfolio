// The loading screen is plain HTML in index.html, so it shows up before this script has arrived.
// Here it learns how far things are, and when it can go.

const { arrival } = window // see index.html
const screen = document.getElementById('loading')
const tasks = []

const LONGEST = 5000 // milliseconds. Nothing in here is worth waiting longer for

/** Goes on after a while, even if the task never ends. */
export function notForever(task) {
  return Promise.race([task, new Promise((resolve) => setTimeout(resolve, LONGEST))])
}

/** The page opens after this task, whether it works out or not. */
export function waitFor(task) {
  tasks.push(notForever(task).catch((error) => console.error('Not loaded:', error)))
}

export const allTasks = () => Promise.all(tasks)

/** One more part is ready: script, logos, shaders or pictures. */
export const markReady = (part) => arrival.done(part)

/** The bulb lights up and is pulled out of the picture. Answers false when that has already happened. */
export function closeLoadingScreen() {
  if (arrival.isOpen) return false
  arrival.open()
  document.documentElement.classList.remove('is-loading')
  screen.classList.add('is-done')
  setTimeout(() => screen.remove(), 1000)
  return true
}
