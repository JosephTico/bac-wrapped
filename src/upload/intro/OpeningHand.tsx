import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react'
import { Fitted } from '../../app/Fitted'
import { kickLivery } from '../../app/kick'
import { NAMES_FLOOR, SHORT_LINE_GROWTH } from '../../app/Wordmark'
import { getOpeningPhase, openingPlan, setOpeningPhase, SETTLE_MS, stagePlace, useOpeningPhase, type OpeningPlan } from './opening'
import { STILL_THEMES } from './stills/fingerprint'
import { STILLS } from './stills/files'
import { STILL_STORIES } from './stills/print'
import './opening.css'

/** A still is shown once it is whole: one already in when its board mounts, or as it arrives. */
function showWhenIn(image: HTMLImageElement | null) {
  if (image?.complete && image.naturalWidth > 0) image.dataset.ready = ''
}

/** What a person does that ends the opening at once. Files dragged over the window end it too, and the drop then works. */
const SKIPS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'dragenter'] as const

/**
 * The run: the other banks' names, each fitted to the wordmark's width as the
 * mark sets a bank's name, all laid out once and stacked on its first line.
 * The CSS shows them one at a time. A picture for the eye: the heading still
 * reads `BAC Wrapped`.
 */
export function BankRun({ names }: { names: readonly string[] }) {
  return (
    <span className="opening-banks" aria-hidden="true">
      <Fitted as="span" lines={names} minStretch={NAMES_FLOOR} fill={SHORT_LINE_GROWTH} />
    </span>
  )
}

/**
 * The opening's stage directions, and its hand of boards. Rendered as a child
 * of the page (`main`), which carries the phase as `data-opening`; the CSS
 * does the moving. This component measures where things go, keeps time, and
 * listens for the person who would rather get on with it.
 */
export function Opening({ names }: { names: number }) {
  const phase = useOpeningPhase()
  const hand = useRef<HTMLDivElement>(null)
  // Planned once, when the page mounts: how late the code is decides how much of the run there is time for.
  const count = useRef(names)
  const plan = useRef<OpeningPlan | null>(null)
  const planned = () => {
    const firstPaint = performance.getEntriesByName('first-paint')[0]?.startTime ?? performance.now()
    return (plan.current ??= openingPlan(count.current, performance.now() - firstPaint))
  }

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
      // The run's names are stacked on the first line: its height, as laid out.
      const line = mark.querySelector<HTMLElement>('.fitted-line')
      if (line) main.style.setProperty('--bank-line', `${line.offsetHeight}px`)
    }
    // The run's times, for the CSS that plays it.
    const run = planned()
    run.names.forEach((name, index) => {
      main.style.setProperty(`--at-${index}`, `${name.at}ms`)
      main.style.setProperty(`--for-${index}`, `${name.for}ms`)
    })
    if (run.back !== null && run.names.length > 0) {
      main.style.setProperty('--run-at', `${run.names[0].at}ms`)
      main.style.setProperty('--run-for', `${run.back - run.names[0].at}ms`)
      main.style.setProperty('--back-at', `${run.back}ms`)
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
    const { stage, back } = planned()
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
    // `BAC` lands with weight: the livery answers, as it does when the mark takes a bank's name.
    if (back !== null) timers.push(setTimeout(() => kickLivery(hand.current?.parentElement?.querySelector('.upload-wordmark')), back))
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
      {STILL_STORIES.map((story, index) => (
        <span key={story} className="opening-board" data-theme={STILL_THEMES[story]} style={{ '--i': index } as CSSProperties}>
          {/* Decoration: the page cannot be reached while the hand is out, and the opening says nothing. */}
          <img
            src={STILLS[story]}
            alt=""
            decoding="async"
            draggable={false}
            // The cover is the one that becomes the preview: it goes first.
            fetchPriority={story === 'cover' ? 'high' : undefined}
            ref={showWhenIn}
            onLoad={(event) => showWhenIn(event.currentTarget)}
          />
        </span>
      ))}
    </div>
  )
}
