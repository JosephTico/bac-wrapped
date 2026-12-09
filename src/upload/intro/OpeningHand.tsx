import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react'
import { getOpeningPhase, setOpeningPhase, SETTLE_MS, stageLength, stagePlace, useOpeningPhase } from './opening'
import './opening.css'

/** The hand: one board per kind of story, by its colour, each with a glimpse of its shape and no word or figure to read. */
const HAND = ['jade', 'tomato', 'fluor', 'night', 'cobalt'] as const

/** What a person does that ends the opening at once. Files dragged over the window end it too, and the drop then works. */
const SKIPS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'dragenter'] as const

/**
 * The opening's stage directions, and its hand of boards. Rendered as a child
 * of the page (`main`), which carries the phase as `data-opening`; the CSS
 * does the moving. This component measures where things go, keeps time, and
 * listens for the person who would rather get on with it.
 */
export function Opening() {
  const phase = useOpeningPhase()
  const hand = useRef<HTMLDivElement>(null)

  // The stage: where the wordmark stands, measured from its place in the header. Before the first paint, and again whenever its box changes (its font arriving, the fitting).
  useLayoutEffect(() => {
    // Its own element's parent, not a ref from above: a parent's ref is set after its children's layout effects.
    const main = hand.current?.parentElement
    const mark = main?.querySelector<HTMLElement>('.upload-wordmark')
    if (!main || !mark || getOpeningPhase() !== 'stage') return
    const place = () => {
      if (getOpeningPhase() !== 'stage') return
      for (const name of ['--open-x', '--open-y', '--open-s']) main.style.removeProperty(name)
      const box = mark.getBoundingClientRect()
      const to = stagePlace(box, { width: window.innerWidth, height: window.innerHeight })
      main.style.setProperty('--open-x', `${to.x}px`)
      main.style.setProperty('--open-y', `${to.y}px`)
      main.style.setProperty('--open-s', String(to.scale))
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(mark)
    window.addEventListener('resize', place)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', place)
    }
  }, [])

  // The clock, and the ways out.
  useEffect(() => {
    if (getOpeningPhase() === null) return
    const firstPaint = performance.getEntriesByName('first-paint')[0]?.startTime ?? performance.now()
    const stage = stageLength(firstPaint, performance.now())
    const end = () => setOpeningPhase(null)
    const settle = () => {
      // The hand gathers where the preview's board is.
      const frame = hand.current?.parentElement?.querySelector('.intro-frame')?.getBoundingClientRect()
      const layer = hand.current
      const board = layer?.querySelector<HTMLElement>('.opening-board')
      if (frame && layer && board) {
        const within = layer.getBoundingClientRect()
        layer.style.setProperty('--gather-x', `${frame.left + frame.width / 2 - within.width / 2}px`)
        layer.style.setProperty('--gather-y', `${frame.top + frame.height / 2 - within.height * 0.66}px`)
        layer.style.setProperty('--gather-s', String(frame.width / board.offsetWidth))
      }
      setOpeningPhase('settle')
    }
    const timers = [setTimeout(settle, stage), setTimeout(end, stage + SETTLE_MS)]
    for (const type of SKIPS) window.addEventListener(type, end, { capture: true, passive: true })
    return () => {
      for (const timer of timers) clearTimeout(timer)
      for (const type of SKIPS) window.removeEventListener(type, end, { capture: true })
    }
  }, [])

  // Leaving the page mid-opening (a link that opens the player) ends it for good. Not the remount React does in development.
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      setTimeout(() => {
        if (!mounted.current) setOpeningPhase(null)
      }, 0)
    }
  }, [])

  if (phase === null) return null
  return (
    <div ref={hand} className="opening-hand" data-phase={phase} aria-hidden="true">
      {HAND.map((theme, index) => (
        <span key={theme} className="opening-board" data-theme={theme} style={{ '--i': index } as CSSProperties} />
      ))}
    </div>
  )
}
