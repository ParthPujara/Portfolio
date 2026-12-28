import { useLayoutEffect } from 'react'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

const KEY = 'scroll-y'

/**
 * Puts the page back where it was after a reload or the back button, before anything is drawn.
 * The browser's own version runs at a random moment around the first render, sometimes not at all.
 * Must stay the first child of the page, so the sections below read the right scroll position.
 */
export default function ScrollMemory() {
  useLayoutEffect(() => {
    ScrollTrigger.clearScrollMemory('manual')

    const save = () => {
      try {
        sessionStorage.setItem(KEY, window.scrollY)
      } catch {
        // Storage is blocked: the page simply opens at the top
      }
    }
    window.addEventListener('pagehide', save)

    try {
      const [navigation] = performance.getEntriesByType('navigation')
      if (navigation?.type !== 'navigate') window.scrollTo(0, Number(sessionStorage.getItem(KEY)))
    } catch {
      // Same as above
    }

    return () => window.removeEventListener('pagehide', save)
  }, [])

  return null
}
