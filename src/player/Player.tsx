import { memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import type { WrappedData } from '../insights/types'
import { renderPoster } from '../share/poster'
import { downloadBlob, posterFileName } from '../share/share'
import { ShareSheet } from '../share/ShareSheet'
import type { StoryId } from '../stories/ids'
import { STORIES } from '../stories/registry'
import { StorySlotContext, type StepDirection, type StoryActions, type StoryDefinition, type StorySlotState } from '../stories/types'
import {
  indexAt,
  isAligned,
  isVisitHeld,
  mountedIndices,
  offsetOf,
  panelsInView,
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
const noop = () => {}

/**
 * Where the browser runs scroll-driven animations, the cube turns on the
 * compositor from each panel's view timeline. Elsewhere the feed writes its
 * scroll position to `--turn` once per frame and the same transform is
 * computed from it.
 */
const SCROLL_TIMELINES = typeof CSS !== 'undefined' && CSS.supports('animation-timeline: view()')

/** A story turning out of view: frozen where it was until no part of it shows. */
interface Leaving {
  index: number
  epoch: number
}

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
  const [leaving, setLeaving] = useState<Leaving | null>(null)
  const [landed, setLanded] = useState(true)
  /** The story the feed last landed on: its neighbours are mounted ahead of the next turn. */
  const [anchor, setAnchor] = useState(position.index)
  const [userPaused, setUserPaused] = useState(initialPaused)
  const [held, setHeld] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [heldVisit, setHeldVisit] = useState<VisitHold>(null)
  const [settledEpoch, setSettledEpoch] = useState(-1)
  const [downloadFailed, setDownloadFailed] = useState(false)
  const hidden = usePageHidden()
  const reducedMotion = useReducedMotion()

  const playing = !userPaused && !held && !hidden && !sharing
  // Mid-turn the clock waits: only a landed story counts down. A story control only stops the advance.
  const advancing = playing && landed && !waiting && !isVisitHeld(heldVisit, position)
  const current = playable[position.index]
  const duration = useMemo(() => (current ? storyDuration(current, data) : 0), [current, data])
  const theme = themes[position.index]

  const feed = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const positionRef = useRef(position)
  const leavingRef = useRef(leaving)
  const landedRef = useRef(landed)
  const stepHandler = useRef<((direction: StepDirection) => boolean) | null>(null)
  /** Where a programmatic scroll is heading, until it lands. */
  const aim = useRef<number | null>(null)
  /** A jump past the neighbours: the stories in between are not visited on the way. */
  const jumping = useRef(false)

  /** A story becomes the one playing: a fresh visit; the one before freezes until it is out of view. */
  const enter = useCallback((index: number) => {
    const before = positionRef.current
    const next = visit(before, index)
    positionRef.current = next
    stepHandler.current = null
    leavingRef.current = index === before.index ? null : { index: before.index, epoch: before.epoch }
    setPosition(next)
    setLeaving(leavingRef.current)
    setWaiting(false)
    setDownloadFailed(false)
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
      jumping.current = Math.abs(index - positionRef.current.index) > 1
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
      if (target === positionRef.current.index && aim.current === null) enter(target)
      else scrollToIndex(target)
    },
    [count, enter, scrollToIndex],
  )
  /** The next story, past any inner steps: what the clock does when it runs out. */
  const toNext = useCallback(() => {
    const target = stepTarget(aim.current ?? positionRef.current.index, 'next', count)
    if (target !== null) scrollToIndex(target)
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

  // The scroller is the source of truth. Per frame this reads `scrollLeft`
  // (and, without scroll timelines, writes `--turn`); state changes only when the story playing changes.
  useLayoutEffect(() => {
    const element = feed.current
    if (!element) return
    let width = element.clientWidth
    let frame = 0
    let idle = 0
    const update = () => {
      frame = 0
      const offset = element.scrollLeft
      if (!SCROLL_TIMELINES) element.style.setProperty('--turn', String(width > 0 ? offset / width : 0))
      if (!jumping.current) {
        const index = indexAt(offset, width, count)
        if (index !== positionRef.current.index) enter(index)
      }
      const gone = leavingRef.current
      if (gone && !panelsInView(offset, width, count).includes(gone.index)) {
        leavingRef.current = null
        setLeaving(null)
      }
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
      jumping.current = false
      aim.current = null
      update()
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
    // Where snap events exist, the snapped panel is the settled story.
    const onSnap = (event: Event) => {
      const target = (event as Event & { snapTargetInline?: Element | null }).snapTargetInline
      const index = target instanceof HTMLElement ? Number(target.dataset.index) : Number.NaN
      if (Number.isInteger(index) && index !== positionRef.current.index && !jumping.current) enter(index)
      land()
    }
    // The person takes over from a programmatic scroll.
    const onTakeOver = () => {
      aim.current = null
      jumping.current = false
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
  }, [count, enter, endPress, reducedMotion, armTurn])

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
    press.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, timer, held: false, moved: false }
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
    // A tap that stops a turn only stops it.
    if (started.moved || started.held || !landedRef.current) return
    const box = event.currentTarget.getBoundingClientRect()
    const direction = tapMove(event.clientX - box.left, event.clientY - box.top, box.width, box.height)
    if (direction) go(direction)
  }

  async function download() {
    if (!current) return
    setDownloadFailed(false)
    try {
      downloadBlob(await renderPoster(current, data, { theme }), posterFileName(current, data))
    } catch (error) {
      console.error(error)
      setDownloadFailed(true)
    }
  }

  const onSettled = useCallback((epoch: number) => setSettledEpoch(epoch), [])
  const onControl = useCallback(() => setHeldVisit(positionRef.current.epoch), [])

  if (!current) return null

  const paused = held || userPaused
  const mounted = new Set(mountedIndices(anchor, count))
  mounted.add(position.index)
  if (leaving) mounted.add(leaving.index)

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
            const state = index === position.index ? 'active' : index === leaving?.index ? 'leaving' : 'idle'
            const epoch = state === 'active' ? position.epoch : state === 'leaving' ? leaving!.epoch : -1
            return (
              <Panel
                key={story.id}
                index={index}
                story={story}
                theme={themes[index]}
                data={data}
                label={`${index + 1} de ${count}: ${story.title}`}
                mounted={mounted.has(index)}
                state={state}
                playing={playing}
                reducedMotion={reducedMotion}
                epoch={epoch}
                barShown={state !== 'idle' && settledEpoch === epoch}
                downloadFailed={state === 'active' && downloadFailed}
                setWaiting={setWaiting}
                onControl={onControl}
                onSettled={onSettled}
                setStepHandler={setStepHandler}
                onDownload={download}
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
  /** Playing, frozen while it turns away, or neither. */
  state: 'active' | 'leaving' | 'idle'
  playing: boolean
  reducedMotion: boolean
  epoch: number
  /** The story has settled: its share bar is there. */
  barShown: boolean
  downloadFailed: boolean
  setWaiting(waiting: boolean): void
  /** A control inside the story was activated: the visit stops auto-advancing. */
  onControl(): void
  onSettled(epoch: number): void
  setStepHandler: StorySlotState['setStepHandler']
  onDownload(): void
  actions: StoryActions
}

const Panel = memo(function Panel(props: PanelProps) {
  const { index, story, theme, data, label, mounted, state, playing, reducedMotion, epoch, barShown, downloadFailed } = props
  const { setWaiting, onControl, onSettled, setStepHandler, onDownload, actions } = props
  const active = state === 'active'
  // A leaving story keeps its visit and stops in place; only the playing one talks to the player.
  const slot = useMemo<StorySlotState>(
    () => ({
      active: state !== 'idle',
      playing: active && playing,
      reducedMotion,
      epoch,
      setWaiting: active ? setWaiting : noop,
      setSettled: active ? () => onSettled(epoch) : noop,
      setStepHandler: active ? setStepHandler : noop,
      actions,
    }),
    [state, active, playing, reducedMotion, epoch, setWaiting, onSettled, setStepHandler, actions],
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
                onPointerDownCapture={(event) => isControl(event.target) && onControl()}
                onKeyDownCapture={(event) => (event.key === 'Enter' || event.key === ' ') && isControl(event.target) && onControl()}
                onClickCapture={(event) => isControl(event.target) && onControl()}
              >
                <Component data={data} />
              </div>
            </StorySlotContext>
            {shareBar && (
              <div className="player-share" data-shown={barShown || undefined} inert={!barShown || !active}>
                {downloadFailed && (
                  <p className="player-share-error" role="alert">
                    No se pudo crear la imagen. Probá de nuevo.
                  </p>
                )}
                <button type="button" className="player-share-button" onClick={actions.share}>
                  Compartir
                </button>
                <button type="button" className="player-download" aria-label="Descargar imagen" onClick={onDownload}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />
                  </svg>
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
})
