import { memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import type { WrappedData } from '../insights/types'
import { ShareSheet } from '../share/ShareSheet'
import { cue, silent, sound, SoundToggle } from '../sound'
import type { StoryId } from '../stories/ids'
import { holdsVisit } from '../stories/kit/visit'
import { STORIES } from '../stories/registry'
import { StorySlotContext, type StepDirection, type StoryActions, type StoryDefinition, type StorySlotState } from '../stories/types'
import {
  BROWSE_LINGER_MS,
  FINALE_S,
  followStop,
  hasShareBar,
  indexAt,
  inView,
  isAligned,
  isQuickMove,
  isStopped,
  isVisitHeld,
  landOn,
  mountedIndices,
  NO_STOP,
  OFFER_NEXT_AFTER_MS,
  offersNext,
  offsetOf,
  playableStories,
  resolveThemes,
  stepTarget,
  storyDuration,
  tapMove,
  visit,
  type Position,
  type VisitHold,
} from './sequence'
import { usePageHidden } from './usePageHidden'
import { useReducedMotion } from './useReducedMotion'
import './player.css'

/** A press this long pauses instead of navigating. */
const HOLD_MS = 220
/** Pointer travel, in px, after which a press is no longer a tap and navigates nowhere. */
const TAP_SLOP = 10
/** Without `scrollend`, a scroll is over once no scroll event has come for this long. */
const SCROLL_IDLE_MS = 120
/** How long a turn that was prepared and never came stays prepared. */
const ARM_MS = 300
/** Sideways travel of a finger, in px, that says it is turning the page and not scrolling a list of the story. */
const TURN_INTENT_PX = 6
/** A list of the story is still moving if it scrolled this recently. */
const LIST_QUIET_MS = 250
/** Frames the feed may stand still short of where it is going, with no finger on it, before it is taken on: long enough that no scroll under way is ever that slow. */
const STUCK_FRAMES = 8
/** Times a feed that stands still is sent on before it is left where it is. */
const RESUME_TRIES = 4

/** Targets that keep their own pointer and key behaviour inside the feed. */
const INTERACTIVE = 'a[href], button, input, select, textarea, label, summary, [role="button"], [data-interactive]'

const isControl = (target: EventTarget) => target instanceof Element && target.closest(INTERACTIVE) !== null

/** Whether a touch lands on something of the story that scrolls up and down: a sheet, a panel's rows. */
function inList(target: EventTarget | null, feed: Element): boolean {
  for (let node = target instanceof Element ? target : null; node && node !== feed; node = node.parentElement) {
    if (node.scrollHeight <= node.clientHeight + 1) continue
    const overflow = getComputedStyle(node).overflowY
    if (overflow === 'auto' || overflow === 'scroll') return true
  }
  return false
}
/** A story control whose use holds the visit: all of them except the ones a story marks one-way. */
const holdsClock = (target: EventTarget) => isControl(target) && holdsVisit(target as Element)
const noop = () => {}

/**
 * Where the browser runs scroll-driven animations, the cube turns on the
 * compositor from each panel's view timeline. Elsewhere the feed writes its
 * scroll position to `--turn` once per frame and the same transform is
 * computed from it.
 */
const SCROLL_TIMELINES = typeof CSS !== 'undefined' && CSS.supports('animation-timeline: view()')

export interface PlayerProps {
  data: WrappedData
  /** The sample Wrapped: the wordmark's sticker says so. */
  sample?: boolean
  /** Start on this story when it plays for `data`. */
  initialStory?: StoryId
  initialPaused?: boolean
  /** Defaults to every registered story. */
  stories?: readonly StoryDefinition[]
  /** Back to the upload page; the Wrapped stays in memory. */
  onClose(): void
  /** The summary's `Empezar de cero`. */
  onStartOver(): void
}

/**
 * The stories side by side in a native horizontal scroller with mandatory
 * snapping: the finger and the trackpad move them with the platform's own
 * momentum, the nearest story clicks into place, and the panels turn like
 * the faces of a box as they go. The player only reads where the scroller
 * is; every move it makes itself is a `scrollTo`.
 */
export function Player({ data, sample = false, initialStory, initialPaused = false, stories = STORIES, onClose, onStartOver }: PlayerProps) {
  const playable = useMemo(() => playableStories(stories, data), [stories, data])
  const themes = useMemo(() => resolveThemes(playable.map((story) => story.theme)), [playable])
  const count = playable.length
  const [position, setPosition] = useState<Position>(() => ({
    index: Math.max(0, playable.findIndex((story) => story.id === initialStory)),
    epoch: 0,
  }))
  const [landed, setLanded] = useState(true)
  /** The story the feed last landed on: its neighbours are mounted ahead of the next turn. */
  const [anchor, setAnchor] = useState(position.index)
  const [userPaused, setUserPaused] = useState(initialPaused)
  const [held, setHeld] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [heldVisit, setHeldVisit] = useState<VisitHold>(null)
  const [settledEpoch, setSettledEpoch] = useState(-1)
  /** The visit whose own length has run: it is in its finale. */
  const [finaleOf, setFinaleOf] = useState<Position | null>(null)
  const hidden = usePageHidden()
  const reducedMotion = useReducedMotion()

  const playing = !userPaused && !held && !hidden && !sharing
  const visitHeld = isVisitHeld(heldVisit, position)
  // Mid-turn the clock waits: only a landed story counts down. A story control only stops the advance.
  const advancing = playing && landed && !waiting && !visitHeld
  const current = playable[position.index]
  const duration = useMemo(() => (current ? storyDuration(current, data) : 0), [current, data])
  const theme = themes[position.index]

  const feed = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const chrome = useRef<HTMLDivElement>(null)
  const positionRef = useRef(position)
  const landedRef = useRef(landed)
  const stepHandler = useRef<((direction: StepDirection) => boolean) | null>(null)
  /** Where a programmatic scroll is heading, until it lands. */
  const aim = useRef<number | null>(null)
  /** Where the turn under way was sent, kept when a touch takes the aim: a touch that halts the turn and goes nowhere must not leave it halted. */
  const heading = useRef<number | null>(null)
  /** Starts the watch over a turn that was just sent: set by the feed's effect. */
  const watchTurn = useRef(() => {})
  /** The turn under way: whether a person's finger or wheel is in it, and whether its cue has played. A turn the clock makes has neither. */
  const turn = useRef({ person: false, cued: false })

  /**
   * Quick browsing: a person moving through stories faster than they can be
   * read sees a label that names where the turn is heading, so they know
   * where they are. It follows their moves and leaves shortly after the feed
   * lands and stays.
   */
  const [browse, setBrowse] = useState({ index: 0, shown: false })
  const browsing = useRef(false)
  const browseTimer = useRef(0)
  /** When the person's last turn started or landed. */
  const lastTurn = useRef<number | null>(null)
  /** A turn the person starts: to `target`, or wherever their swipe goes when null. */
  const noteMove = useCallback((target: number | null) => {
    const now = performance.now()
    const quick = isQuickMove(lastTurn.current, now, !landedRef.current)
    lastTurn.current = now
    if (!quick && !browsing.current) return
    browsing.current = true
    clearTimeout(browseTimer.current)
    if (target !== null) setBrowse({ index: target, shown: true })
  }, [])
  useEffect(() => () => clearTimeout(browseTimer.current), [])

  /**
   * The feed settles on a story: the one visited from now on. Only here, never
   * mid-turn: the story left is off screen by now and is rewound out of sight,
   * and the new one, kept at its start while it turned in, only presses play.
   * Landing back where the turn began is the same visit and changes nothing.
   */
  const settle = useCallback((next: Position) => {
    if (next === positionRef.current) return
    positionRef.current = next
    stepHandler.current = null
    setPosition(next)
    setWaiting(false)
    // A pause belongs to the story it was made on: the next one plays.
    setUserPaused(false)
  }, [])

  /**
   * Puts the panels on their turn before the first scrolled frame, so a scroll timeline
   * that resolves a frame late never shows its start pose. Taken off again if no scroll follows.
   *
   * Both rebuild the layers every story sits on, and iOS drops what a finger is doing to a
   * list of the story when that happens under it: the list stops following, and a finger
   * that was resting no longer scrolls it at all. So the panels are never taken off their
   * turn under a finger or while a list still moves, and a finger that lands on a list
   * prepares nothing until it shows that it is turning the page.
   */
  const armTimer = useRef(0)
  const fingerDown = useRef(false)
  const listMovedAt = useRef(0)
  const disarmTurn = useCallback(function disarm() {
    clearTimeout(armTimer.current)
    const element = feed.current
    if (!element || !landedRef.current) return
    if (fingerDown.current || performance.now() - listMovedAt.current < LIST_QUIET_MS) {
      armTimer.current = window.setTimeout(disarm, LIST_QUIET_MS)
      return
    }
    element.removeAttribute('data-turning')
  }, [])
  const armTurn = useCallback(() => {
    const element = feed.current
    if (!element || reducedMotion) return
    element.setAttribute('data-turning', '')
    clearTimeout(armTimer.current)
    armTimer.current = window.setTimeout(disarmTurn, ARM_MS)
  }, [reducedMotion, disarmTurn])

  const scrollToIndex = useCallback(
    (index: number) => {
      const element = feed.current
      if (!element) return
      aim.current = index
      heading.current = index
      armTurn()
      element.scrollTo({ left: offsetOf(index, element.clientWidth), behavior: reducedMotion ? 'instant' : 'smooth' })
      watchTurn.current()
    },
    [reducedMotion, armTurn],
  )

  /** A next/previous from the user: the story may consume it as an internal step. */
  const go = useCallback(
    (direction: StepDirection) => {
      if (aim.current === null && stepHandler.current?.(direction)) return
      const target = stepTarget(aim.current ?? positionRef.current.index, direction, count)
      if (target === null) return
      // Heard as the turn starts, inside the press that asked for it.
      cue(direction)
      // `previous` on the first story restarts it where it is.
      if (target === positionRef.current.index && aim.current === null) return settle(visit(positionRef.current, target))
      turn.current.cued = true
      noteMove(target)
      scrollToIndex(target)
    },
    [count, settle, scrollToIndex, noteMove],
  )
  /** The next story, past any inner steps: what the clock does when it runs out. Nobody asked for it, so nothing is heard. */
  const toNext = useCallback(() => {
    const target = stepTarget(aim.current ?? positionRef.current.index, 'next', count)
    if (target === null) return
    turn.current = { person: false, cued: false }
    scrollToIndex(target)
  }, [count, scrollToIndex])

  const setStepHandler = useCallback((handler: ((direction: StepDirection) => boolean) | null) => {
    stepHandler.current = handler
  }, [])
  const share = useCallback(() => setSharing(true), [])

  const actions = useMemo<StoryActions>(
    () => ({
      share,
      goTo(id) {
        const index = playable.findIndex((story) => story.id === id)
        if (index < 0) return
        cue(index < positionRef.current.index ? 'previous' : 'next')
        turn.current.cued = true
        scrollToIndex(index)
      },
      startOver: onStartOver,
      close: onClose,
    }),
    [share, playable, scrollToIndex, onStartOver, onClose],
  )

  // Tap and hold share one press; a press that travels, or turns into a swipe, is neither.
  const press = useRef<{ pointerId: number; x: number; y: number; timer: number; held: boolean; moved: boolean } | null>(null)
  const endPress = useCallback(() => {
    const started = press.current
    if (!started) return
    clearTimeout(started.timer)
    press.current = null
    setHeld(false)
  }, [])

  // The scroller is the source of truth. Per frame this reads `scrollLeft` (and, without
  // scroll timelines, writes `--turn`); state changes only when the feed lands.
  useLayoutEffect(() => {
    const element = feed.current
    if (!element) return
    let width = element.clientWidth
    let frame = 0
    let idle = 0
    // The chrome's ink follows the turn: the two stories in view, mixed by how much of each shows.
    // Each panel carries its theme, so its colours are read from it, once per theme.
    const panels = element.getElementsByClassName('player-slot')
    const inks = new Map<string, { fg: string; bg: string }>()
    const inkOf = (index: number) => {
      const panel = panels[index]
      if (!panel) return null
      const theme = panel.getAttribute('data-theme') ?? ''
      let ink = inks.get(theme)
      if (!ink) {
        const style = getComputedStyle(panel)
        ink = { fg: style.getPropertyValue('--color-fg').trim(), bg: style.getPropertyValue('--color-bg').trim() }
        inks.set(theme, ink)
      }
      return ink
    }
    const update = () => {
      frame = 0
      if (!SCROLL_TIMELINES) element.style.setProperty('--turn', String(width > 0 ? element.scrollLeft / width : 0))
      const bar = chrome.current
      const { from, to, share } = inView(element.scrollLeft, width, count)
      const a = inkOf(from)
      const b = inkOf(to)
      if (!bar || !a || !b) return
      const percent = `${(share * 100).toFixed(1)}%`
      bar.style.setProperty('--color-fg', share < 0.001 || a.fg === b.fg ? a.fg : `color-mix(in oklab, ${b.fg} ${percent}, ${a.fg})`)
      bar.style.setProperty('--color-bg', share < 0.001 || a.bg === b.bg ? a.bg : `color-mix(in oklab, ${b.bg} ${percent}, ${a.bg})`)
      // While browsing, the label names where a press is heading, or the story a swipe shows most of.
      if (browsing.current) {
        const index = aim.current ?? indexAt(element.scrollLeft, width, count)
        setBrowse((old) => (old.shown && old.index === index ? old : { index, shown: true }))
      }
    }
    /** In place: on a story, and on the one the turn was sent to if it was sent. */
    const arrived = (left: number) => isAligned(left, width) && (heading.current === null || indexAt(left, width, count) === heading.current)
    let tries = 0
    /** A feed stopped short goes on to where its turn was heading, or to the nearer story. Never under a finger. */
    const resume = () => {
      if (fingerDown.current) return
      // A feed that will not go where it was sent is left where it is.
      if (heading.current !== null && ++tries > RESUME_TRIES) heading.current = null
      if (heading.current !== null) aim.current = heading.current
      element.scrollTo({ left: offsetOf(heading.current ?? indexAt(element.scrollLeft, width, count), width), behavior: reducedMotion ? 'instant' : 'smooth' })
    }
    const land = () => {
      clearTimeout(idle)
      // A scroll that ended short: input the browser did not snap (wheel events without gesture phases), or a touch that halted a turn.
      if (!arrived(element.scrollLeft)) return resume()
      aim.current = null
      heading.current = null
      tries = 0
      update()
      const from = positionRef.current.index
      const to = indexAt(element.scrollLeft, width, count)
      // A swipe has no press to play its cue in: it is heard as the story lands. One cue per landing.
      if (to !== from && turn.current.person && !turn.current.cued) cue(to > from ? 'next' : 'previous')
      if (turn.current.person || turn.current.cued) lastTurn.current = performance.now()
      if (browsing.current) {
        clearTimeout(browseTimer.current)
        browseTimer.current = window.setTimeout(() => {
          browsing.current = false
          setBrowse((old) => ({ ...old, shown: false }))
        }, BROWSE_LINGER_MS)
      }
      turn.current = { person: false, cued: false }
      settle(landOn(positionRef.current, to))
      if (!landedRef.current) {
        landedRef.current = true
        setLanded(true)
      }
      // At rest no panel carries a transform: text stays sharp and nothing stays on a 3D layer.
      disarmTurn()
      // Mounting the next neighbour is the heaviest render the player does: never mid-turn, and interruptible.
      const index = positionRef.current.index
      startTransition(() => setAnchor(index))
    }
    const hasScrollEnd = 'onscrollend' in element
    /**
     * A turn has arrived once the feed is in place two frames running. The browser says so itself
     * (`scrollend`, a snap event, or silence) some frames later, and on a phone many: the story
     * that has arrived should not wait for it, since its start is what the person is looking for.
     *
     * And a turn can be halted: on a phone a touch stops a scroll that is under way, even one that
     * has not moved yet, and a tap leaves it there with the browser already done. Standing still
     * short of its place with no finger on it, the feed is taken on. So a turn that was sent is
     * watched from the press, not from its first scroll.
     */
    let lastLeft = NaN
    let stillFrames = 0
    const step = () => {
      update()
      // Nothing under way: at rest, and sent nowhere.
      if (landedRef.current && heading.current === null) return
      const left = element.scrollLeft
      if (left !== lastLeft || fingerDown.current) stillFrames = 0
      else if (arrived(left)) return land()
      else if (++stillFrames >= STUCK_FRAMES) {
        stillFrames = 0
        resume()
      }
      lastLeft = left
      frame = requestAnimationFrame(step)
    }
    watchTurn.current = () => {
      lastLeft = NaN
      stillFrames = 0
      tries = 0
      if (!frame) frame = requestAnimationFrame(step)
    }
    const onScroll = () => {
      if (press.current) endPress()
      if (landedRef.current) {
        // A swipe or a wheel starts a turn here, from rest; a press has already said where it goes.
        if (aim.current === null && turn.current.person) noteMove(null)
        landedRef.current = false
        lastLeft = NaN
        element.setAttribute('data-turning', '')
        setLanded(false)
      }
      if (!frame) frame = requestAnimationFrame(step)
      if (!hasScrollEnd) {
        clearTimeout(idle)
        idle = window.setTimeout(land, SCROLL_IDLE_MS)
      }
    }
    // Where snap events exist, a snap marks the end of the scroll as `scrollend` does.
    const onSnap = () => land()
    // The person takes over from a programmatic scroll.
    const onTakeOver = () => {
      aim.current = null
      turn.current.person = true
    }
    const onWheel = (event: WheelEvent) => {
      onTakeOver()
      heading.current = null
      if (event.deltaX !== 0 && landedRef.current) armTurn()
    }
    /** Where the finger went down, and whether this touch has prepared a turn. */
    let touch = { x: 0, y: 0, armed: false }
    const onTouchStart = (event: TouchEvent) => {
      fingerDown.current = true
      onTakeOver()
      const point = event.touches[0]
      touch = { x: point?.clientX ?? 0, y: point?.clientY ?? 0, armed: false }
      if (!landedRef.current || inList(event.target, element)) return
      touch.armed = true
      armTurn()
    }
    // A finger that landed on a list: sideways, it is turning the page after all.
    const onTouchMove = (event: TouchEvent) => {
      const point = event.touches[0]
      if (!point) return
      // A finger that drags takes the turn over: it no longer goes on by itself to where a press sent it.
      if (Math.hypot(point.clientX - touch.x, point.clientY - touch.y) > TAP_SLOP) heading.current = null
      if (touch.armed || !landedRef.current || event.touches.length > 1) return
      const across = Math.abs(point.clientX - touch.x)
      if (across < TURN_INTENT_PX || across <= Math.abs(point.clientY - touch.y) * 1.5) return
      touch.armed = true
      armTurn()
    }
    const onTouchEnd = (event: TouchEvent) => {
      fingerDown.current = event.touches.length > 0
    }
    // Scroll events do not bubble: heard on the way down, they tell when a list of the story moves.
    const onListScroll = (event: Event) => {
      if (event.target !== element) listMovedAt.current = performance.now()
    }
    const resize = new ResizeObserver(() => {
      width = element.clientWidth
      if (landedRef.current && !isAligned(element.scrollLeft, width)) element.scrollLeft = offsetOf(positionRef.current.index, width)
      update()
    })

    element.scrollLeft = offsetOf(positionRef.current.index, width)
    update()
    element.addEventListener('scroll', onScroll, { passive: true })
    element.addEventListener('scrollend', land)
    element.addEventListener('scrollsnapchange', onSnap)
    element.addEventListener('wheel', onWheel, { passive: true })
    element.addEventListener('touchstart', onTouchStart, { passive: true })
    element.addEventListener('touchmove', onTouchMove, { passive: true })
    element.addEventListener('touchend', onTouchEnd, { passive: true })
    element.addEventListener('touchcancel', onTouchEnd, { passive: true })
    element.addEventListener('scroll', onListScroll, { capture: true, passive: true })
    resize.observe(element)
    return () => {
      cancelAnimationFrame(frame)
      watchTurn.current = () => {}
      clearTimeout(idle)
      resize.disconnect()
      element.removeEventListener('scroll', onScroll)
      element.removeEventListener('scrollend', land)
      element.removeEventListener('scrollsnapchange', onSnap)
      element.removeEventListener('wheel', onWheel)
      element.removeEventListener('touchstart', onTouchStart)
      element.removeEventListener('touchmove', onTouchMove)
      element.removeEventListener('touchend', onTouchEnd)
      element.removeEventListener('touchcancel', onTouchEnd)
      element.removeEventListener('scroll', onListScroll, { capture: true })
    }
  }, [count, settle, endPress, reducedMotion, armTurn, disarmTurn, noteMove])

  // The story clock. The route line is written directly to skip a render per frame.
  const elapsed = useRef(0)
  const route = useRef<HTMLDivElement>(null)
  const fillAt = (index: number) => route.current?.children[index]?.firstElementChild as HTMLElement | undefined
  useLayoutEffect(() => {
    elapsed.current = 0
    for (let index = 0; index < count; index++) {
      const fill = fillAt(index)
      if (fill) fill.style.transform = `scaleX(${index < position.index ? 1 : 0})`
    }
  }, [position, count])
  useEffect(() => {
    if (!advancing || !current) return
    // A story that never advances (`cover`, `summary`) has no clock to run.
    if (!Number.isFinite(duration)) return
    const own = duration * 1000
    const total = own + FINALE_S * 1000
    const fill = fillAt(position.index)
    let last = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      elapsed.current += now - last
      last = now
      const progress = Math.min(1, elapsed.current / total)
      if (fill) fill.style.transform = `scaleX(${progress})`
      // Its own length is over and it stays for the finale: the same value every frame, so one render.
      if (elapsed.current >= own) setFinaleOf(position)
      if (progress < 1) frame = requestAnimationFrame(tick)
      // The clock never asks the story for an internal step.
      else toNext()
    })
    return () => cancelAnimationFrame(frame)
  }, [advancing, current, duration, position, toNext])

  // The next arrow asks for the tap once the person has had the active story stopped for a while.
  // A timer, not the frame loop: nothing runs while it waits.
  const stopped = isStopped({ paused: userPaused, visitHeld, waiting, pressing: held, sharing, turning: !landed, last: position.index === count - 1 })
  const stop = useRef(NO_STOP)
  /** The visit stopped long enough for the arrow to ask, or -1. */
  const [stalledEpoch, setStalledEpoch] = useState(-1)
  // Anything that ends the stop takes the pulse back.
  if (stalledEpoch !== -1 && !stopped) setStalledEpoch(-1)
  useEffect(() => {
    stop.current = followStop(stop.current, stopped, position.epoch, performance.now())
    const since = stop.current.since
    if (since === null) return
    const epoch = position.epoch
    const timer = window.setTimeout(
      () => {
        if (offersNext(stop.current, performance.now())) setStalledEpoch(epoch)
      },
      Math.max(0, Math.ceil(since + OFFER_NEXT_AFTER_MS - performance.now())),
    )
    return () => clearTimeout(timer)
  }, [stopped, position.epoch])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (sharing || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest('input, textarea, select, [contenteditable]')) return
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
      // Arrows and space would also scroll the focused feed natively: one move, ours.
      if (key === 'ArrowRight') {
        event.preventDefault()
        go('next')
      } else if (key === 'ArrowLeft') {
        event.preventDefault()
        go('previous')
      } else if (key === 'Escape') onClose()
      else if (key === 'p') setUserPaused((paused) => !paused)
      else if (key === 's' && current?.poster) share()
      else if (key === ' ' && !target?.closest(INTERACTIVE)) {
        event.preventDefault()
        go('next')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [go, onClose, share, sharing, current])

  // Land keyboard and screen reader users inside the player, not on the unmounted trigger.
  const closeButton = useRef<HTMLButtonElement>(null)
  useEffect(() => closeButton.current?.focus({ preventScroll: true }), [])
  // Focus left in a panel that just went inert returns to the feed, not to the page.
  useEffect(() => {
    const focused = document.activeElement
    if (focused instanceof HTMLElement && focused.closest('[inert]')) feed.current?.focus({ preventScroll: true })
  }, [position.index])

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || isControl(event.target)) return
    const timer = window.setTimeout(() => {
      if (!press.current || press.current.moved) return
      press.current.held = true
      setHeld(true)
    }, HOLD_MS)
    // A press that starts mid-turn (on a panel turning away, whose buttons are inert) only stops the turn, even if the turn lands first.
    press.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, timer, held: false, moved: !landedRef.current }
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const started = press.current
    if (!started || started.pointerId !== event.pointerId) return
    if (Math.hypot(event.clientX - started.x, event.clientY - started.y) > TAP_SLOP) started.moved = true
  }
  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const started = press.current
    if (!started || started.pointerId !== event.pointerId) return
    endPress()
    // A tap that stops a turn only stops it, and one released on a control belongs to the control.
    if (started.moved || started.held || !landedRef.current || isControl(event.target)) return
    // A tap on the frame moves on only once the story has shown everything: while it is still arriving, a tap there is
    // more often a slip than a wish to skip. The arrows, a swipe and the keys move at any time.
    if (settledEpoch !== position.epoch) return
    const box = event.currentTarget.getBoundingClientRect()
    const direction = tapMove(event.clientX - box.left, event.clientY - box.top, box.width, box.height, !current || hasShareBar(current))
    if (direction) go(direction)
  }

  const onSettled = useCallback((epoch: number) => setSettledEpoch(epoch), [])
  const onControl = useCallback(() => setHeldVisit(positionRef.current.epoch), [])

  if (!current) return null

  const paused = held || userPaused
  const mounted = new Set(mountedIndices(anchor, count))
  mounted.add(position.index)

  return (
    <div className="player" data-theme={theme} data-reduced-motion={reducedMotion || undefined}>
      <div ref={stage} className="player-stage" data-theme={theme} data-playing={playing || undefined}>
        <div
          ref={feed}
          className="player-feed"
          data-cube={SCROLL_TIMELINES ? 'timeline' : 'turn'}
          tabIndex={0}
          role="region"
          aria-label="Historias"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={endPress}
          onContextMenu={(event) => {
            if (!isControl(event.target)) event.preventDefault()
          }}
        >
          {playable.map((story, index) => {
            const active = index === position.index
            const epoch = active ? position.epoch : -1
            return (
              <Panel
                key={story.id}
                index={index}
                story={story}
                theme={themes[index]}
                data={data}
                label={`${index + 1} de ${count}: ${story.title}`}
                mounted={mounted.has(index)}
                active={active}
                playing={playing}
                reducedMotion={reducedMotion}
                epoch={epoch}
                barShown={active && settledEpoch === epoch}
                setWaiting={setWaiting}
                onControl={onControl}
                onSettled={onSettled}
                setStepHandler={setStepHandler}
                actions={actions}
              />
            )
          })}
        </div>

        <p className="visually-hidden" aria-live="polite">
          {current.describe(data)}
        </p>

        {/* Over the feed and still while the panels turn under it. Presses outside its buttons reach the feed. */}
        <div ref={chrome} className="player-chrome">
          <div ref={route} className="player-route" aria-hidden="true">
            {playable.map((story, index) => (
              <span key={story.id} className="player-leg" data-waiting={(index === position.index && waiting) || undefined}>
                <span className="player-leg-fill" />
              </span>
            ))}
          </div>

          <p className="player-wordmark">
            <span className="player-wordmark-name">BAC WRAPPED</span>
            {sample && <span className="player-sticker">ejemplo</span>}
          </p>

          <SoundToggle className="player-sound" />
          <button type="button" className="player-nav player-nav-previous" aria-label="Anterior" disabled={position.index === 0} {...silent} onClick={() => go('previous')}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <button
            type="button"
            className="player-nav player-nav-next"
            aria-label="Siguiente"
            disabled={position.index === count - 1}
            // The story is in its finale, or the person has had it stopped for a while: the arrow asks for the tap.
            data-pulse={finaleOf === position || stalledEpoch === position.epoch || undefined}
            {...silent}
            onClick={() => go('next')}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
          <button ref={closeButton} type="button" className="player-close" aria-label="Cerrar" {...sound('leave')} onClick={onClose}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>

          {/* Keyboard and switch access to what a hold does. */}
          <div className="player-keys">
            <button type="button" className="visually-hidden-focusable player-key" onClick={() => setUserPaused((old) => !old)}>
              {userPaused ? 'Seguir' : 'Pausar'}
            </button>
          </div>

          {paused && <p className="player-sticker player-paused">en pausa</p>}

          {/* Decoration for assistive tech: the live region above already names the story that is landed on. */}
          <p className="player-browse" data-theme={themes[browse.index]} data-shown={browse.shown || undefined} aria-hidden="true">
            <span className="player-browse-at">
              {browse.index + 1} de {count}
            </span>
            <span className="player-browse-title">{playable[browse.index]?.title}</span>
          </p>
        </div>
      </div>

      {/* Beside the stage, not inside it: a press on the sheet must not reach the tap zones. */}
      <ShareSheet story={sharing ? current : null} theme={theme} data={data} onClose={() => setSharing(false)} />
    </div>
  )
}

interface PanelProps {
  index: number
  story: StoryDefinition
  theme: string
  data: WrappedData
  label: string
  /** Content mounted; otherwise the panel paints its board only. */
  mounted: boolean
  /** The settled story, the one visited. Every other panel shows its start, also while it turns into view. */
  active: boolean
  playing: boolean
  reducedMotion: boolean
  epoch: number
  /** The story has settled: its share bar is there. */
  barShown: boolean
  setWaiting(waiting: boolean): void
  /** A control inside the story was activated: the visit stops auto-advancing. */
  onControl(): void
  onSettled(epoch: number): void
  setStepHandler: StorySlotState['setStepHandler']
  actions: StoryActions
}

const Panel = memo(function Panel(props: PanelProps) {
  const { index, story, theme, data, label, mounted, active, playing, reducedMotion, epoch, barShown } = props
  const { setWaiting, onControl, onSettled, setStepHandler, actions } = props
  // Only the settled story talks to the player; the others wait at their start.
  const slot = useMemo<StorySlotState>(
    () => ({
      active,
      playing: active && playing,
      reducedMotion,
      epoch,
      setWaiting: active ? setWaiting : noop,
      hold: active ? onControl : noop,
      setSettled: active ? () => onSettled(epoch) : noop,
      setStepHandler: active ? setStepHandler : noop,
      actions,
    }),
    [active, playing, reducedMotion, epoch, setWaiting, onControl, onSettled, setStepHandler, actions],
  )
  const shareBar = hasShareBar(story)
  const { Component } = story
  return (
    <section
      className="player-panel"
      data-index={index}
      data-mounted={mounted || undefined}
      style={{ '--i': index } as CSSProperties}
      aria-hidden={mounted ? undefined : true}
    >
      <div
        className="player-slot"
        data-theme={theme}
        data-active={active || undefined}
        inert={!active}
        role={mounted ? 'group' : undefined}
        aria-roledescription={mounted ? 'historia' : undefined}
        aria-label={mounted ? label : undefined}
      >
        {mounted && (
          <>
            <p className="visually-hidden">{story.describe(data)}</p>
            <StorySlotContext value={slot}>
              <div
                className="player-story"
                aria-hidden={story.interactive ? undefined : true}
                // Capture, so a story that stops propagation still holds the clock.
                onPointerDownCapture={(event) => holdsClock(event.target) && onControl()}
                onKeyDownCapture={(event) => (event.key === 'Enter' || event.key === ' ') && holdsClock(event.target) && onControl()}
                onClickCapture={(event) => holdsClock(event.target) && onControl()}
              >
                <Component data={data} />
              </div>
            </StorySlotContext>
            {shareBar && (
              <div className="player-share" data-shown={barShown || undefined} inert={!barShown || !active}>
                <button type="button" className="player-share-button" {...sound('sheet-open')} onClick={actions.share}>
                  Compartir
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
})
