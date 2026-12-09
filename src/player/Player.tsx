import { memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import type { WrappedData } from '../insights/types'
import { ShareSheet } from '../share/ShareSheet'
import type { StoryId } from '../stories/ids'
import { holdsVisit } from '../stories/kit/visit'
import { STORIES } from '../stories/registry'
import { StorySlotContext, type StepDirection, type StoryActions, type StoryDefinition, type StorySlotState } from '../stories/types'
import {
  followStop,
  indexAt,
  isAligned,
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

/** Targets that keep their own pointer and key behaviour inside the feed. */
const INTERACTIVE = 'a[href], button, input, select, textarea, label, summary, [role="button"], [data-interactive]'

const isControl = (target: EventTarget) => target instanceof Element && target.closest(INTERACTIVE) !== null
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
  const positionRef = useRef(position)
  const landedRef = useRef(landed)
  const stepHandler = useRef<((direction: StepDirection) => boolean) | null>(null)
  /** Where a programmatic scroll is heading, until it lands. */
  const aim = useRef<number | null>(null)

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
   * that resolves a frame late never shows its start pose. Disarmed if no scroll follows.
   */
  const armTimer = useRef(0)
  const armTurn = useCallback(() => {
    const element = feed.current
    if (!element || reducedMotion) return
    element.setAttribute('data-turning', '')
    clearTimeout(armTimer.current)
    armTimer.current = window.setTimeout(() => {
      if (landedRef.current) element.removeAttribute('data-turning')
    }, 300)
  }, [reducedMotion])

  const scrollToIndex = useCallback(
    (index: number) => {
      const element = feed.current
      if (!element) return
      aim.current = index
      armTurn()
      element.scrollTo({ left: offsetOf(index, element.clientWidth), behavior: reducedMotion ? 'instant' : 'smooth' })
    },
    [reducedMotion, armTurn],
  )

  /** A next/previous from the user: the story may consume it as an internal step. */
  const go = useCallback(
    (direction: StepDirection) => {
      if (aim.current === null && stepHandler.current?.(direction)) return
      const target = stepTarget(aim.current ?? positionRef.current.index, direction, count)
      if (target === null) return
      // `previous` on the first story restarts it where it is.
      if (target === positionRef.current.index && aim.current === null) settle(visit(positionRef.current, target))
      else scrollToIndex(target)
    },
    [count, settle, scrollToIndex],
  )
  /** The next story, past any inner steps: what the clock does when it runs out. */
  const toNext = useCallback(() => {
    const target = stepTarget(aim.current ?? positionRef.current.index, 'next', count)
    if (target !== null) scrollToIndex(target)
  }, [count, scrollToIndex])
  const goNext = useCallback(() => go('next'), [go])

  const setStepHandler = useCallback((handler: ((direction: StepDirection) => boolean) | null) => {
    stepHandler.current = handler
  }, [])
  const share = useCallback(() => setSharing(true), [])

  const actions = useMemo<StoryActions>(
    () => ({
      share,
      goTo(id) {
        const index = playable.findIndex((story) => story.id === id)
        if (index >= 0) scrollToIndex(index)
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
    const update = () => {
      frame = 0
      if (!SCROLL_TIMELINES) element.style.setProperty('--turn', String(width > 0 ? element.scrollLeft / width : 0))
    }
    let touching = false
    const land = () => {
      clearTimeout(idle)
      if (!isAligned(element.scrollLeft, width)) {
        // A scroll that ended between two stories (input the browser did not snap, such as wheel
        // events without gesture phases) settles on the nearer one; never under a finger.
        if (!touching) element.scrollTo({ left: offsetOf(indexAt(element.scrollLeft, width, count), width), behavior: reducedMotion ? 'instant' : 'smooth' })
        return
      }
      aim.current = null
      update()
      settle(landOn(positionRef.current, indexAt(element.scrollLeft, width, count)))
      // At rest no panel carries a transform: text stays sharp and nothing stays on a 3D layer.
      element.removeAttribute('data-turning')
      if (!landedRef.current) {
        landedRef.current = true
        setLanded(true)
      }
      // Mounting the next neighbour is the heaviest render the player does: never mid-turn, and interruptible.
      const index = positionRef.current.index
      startTransition(() => setAnchor(index))
    }
    const hasScrollEnd = 'onscrollend' in element
    const onScroll = () => {
      if (press.current) endPress()
      if (landedRef.current) {
        landedRef.current = false
        element.setAttribute('data-turning', '')
        setLanded(false)
      }
      if (!frame) frame = requestAnimationFrame(update)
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
    }
    const onWheel = (event: WheelEvent) => {
      onTakeOver()
      if (event.deltaX !== 0 && landedRef.current) armTurn()
    }
    const onTouchStart = () => {
      touching = true
      onTakeOver()
      if (landedRef.current) armTurn()
    }
    const onTouchEnd = (event: TouchEvent) => {
      touching = event.touches.length > 0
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
    element.addEventListener('touchend', onTouchEnd, { passive: true })
    element.addEventListener('touchcancel', onTouchEnd, { passive: true })
    resize.observe(element)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(idle)
      resize.disconnect()
      element.removeEventListener('scroll', onScroll)
      element.removeEventListener('scrollend', land)
      element.removeEventListener('scrollsnapchange', onSnap)
      element.removeEventListener('wheel', onWheel)
      element.removeEventListener('touchstart', onTouchStart)
      element.removeEventListener('touchend', onTouchEnd)
      element.removeEventListener('touchcancel', onTouchEnd)
    }
  }, [count, settle, endPress, reducedMotion, armTurn])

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
    // A story that never advances (`summary`) has no clock to run.
    if (!Number.isFinite(duration)) return
    const total = duration * 1000
    const fill = fillAt(position.index)
    let last = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      elapsed.current += now - last
      last = now
      const progress = Math.min(1, elapsed.current / total)
      if (fill) fill.style.transform = `scaleX(${progress})`
      if (progress < 1) frame = requestAnimationFrame(tick)
      // The clock never asks the story for an internal step.
      else toNext()
    })
    return () => cancelAnimationFrame(frame)
  }, [advancing, current, duration, position, toNext])

  // The bar offers the next story once the active one has been stopped for a while.
  // A timer, not the frame loop: nothing runs while it waits.
  const stopped = isStopped({ paused: userPaused, visitHeld, waiting, pressing: held, sharing, turning: !landed, last: position.index === count - 1 })
  const stop = useRef(NO_STOP)
  /** The visit whose bar shows its next button, or -1. */
  const [offeredEpoch, setOfferedEpoch] = useState(-1)
  // A turn carries the button away with its story; anything else that ends the stop takes it back.
  if (offeredEpoch !== -1 && !stopped && landed) setOfferedEpoch(-1)
  useEffect(() => {
    stop.current = followStop(stop.current, stopped, position.epoch, performance.now())
    const since = stop.current.since
    if (since === null) return
    const epoch = position.epoch
    const timer = window.setTimeout(
      () => {
        if (offersNext(stop.current, performance.now())) setOfferedEpoch(epoch)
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
    const box = event.currentTarget.getBoundingClientRect()
    const direction = tapMove(event.clientX - box.left, event.clientY - box.top, box.width, box.height)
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
                barShown={active && (settledEpoch === epoch || offeredEpoch === epoch)}
                nextShown={active && offeredEpoch === epoch}
                last={index === count - 1}
                onNext={goNext}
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
        <div className="player-chrome">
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

          <button type="button" className="player-nav player-nav-previous" aria-label="Anterior" disabled={position.index === 0} onClick={() => go('previous')}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <button type="button" className="player-nav player-nav-next" aria-label="Siguiente" disabled={position.index === count - 1} onClick={() => go('next')}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
          <button ref={closeButton} type="button" className="player-close" aria-label="Cerrar" onClick={onClose}>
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
  /** The story has settled, or has stopped long enough to offer the next one: its share bar is there. */
  barShown: boolean
  /** The bar offers the next story: the active one has been stopped for `OFFER_NEXT_AFTER_MS`. */
  nextShown: boolean
  last: boolean
  onNext(): void
  setWaiting(waiting: boolean): void
  /** A control inside the story was activated: the visit stops auto-advancing. */
  onControl(): void
  onSettled(epoch: number): void
  setStepHandler: StorySlotState['setStepHandler']
  actions: StoryActions
}

const Panel = memo(function Panel(props: PanelProps) {
  const { index, story, theme, data, label, mounted, active, playing, reducedMotion, epoch, barShown, nextShown, last } = props
  const { setWaiting, onControl, onSettled, setStepHandler, onNext, actions } = props
  // Only the settled story talks to the player; the others wait at their start.
  const slot = useMemo<StorySlotState>(
    () => ({
      active,
      playing: active && playing,
      reducedMotion,
      epoch,
      setWaiting: active ? setWaiting : noop,
      setSettled: active ? () => onSettled(epoch) : noop,
      setStepHandler: active ? setStepHandler : noop,
      actions,
    }),
    [active, playing, reducedMotion, epoch, setWaiting, onSettled, setStepHandler, actions],
  )
  const shareBar = story.poster !== undefined && story.shareBar !== false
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
                <button type="button" className="player-share-button" onClick={actions.share}>
                  Compartir
                </button>
                {/* Never focused when it appears; after `Compartir` in the tab order once it is there. */}
                {!last && (
                  <button
                    type="button"
                    className="player-next"
                    data-shown={nextShown || undefined}
                    inert={!nextShown}
                    aria-label="Siguiente"
                    onClick={onNext}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M5 12h13M12 6l6 6-6 6" />
                    </svg>
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
})
