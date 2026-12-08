import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import type { WrappedData } from '../insights/types'
import { renderPoster } from '../share/poster'
import { downloadBlob, posterFileName } from '../share/share'
import { ShareSheet } from '../share/ShareSheet'
import type { StoryId } from '../stories/ids'
import { STORIES } from '../stories/registry'
import { StorySlotContext, type StepDirection, type StoryActions, type StoryDefinition, type StorySlotState } from '../stories/types'
import {
  advance,
  isCloseSwipe,
  isVisitHeld,
  jump,
  mountedIndices,
  move,
  playableStories,
  resolveThemes,
  rollOf,
  storyDuration,
  tapMove,
  type Position,
  type Roll,
  type VisitHold,
} from './sequence'
import { usePageHidden } from './usePageHidden'
import { useReducedMotion } from './useReducedMotion'
import './player.css'

/** A press this long pauses instead of navigating. */
const HOLD_MS = 220
/** Pointer travel, in px, after which a press is a drag and no longer a tap. */
const DRAG_SLOP = 10

/** Targets that keep their own pointer and key behaviour inside the stage. */
const INTERACTIVE = 'a[href], button, input, select, textarea, label, summary, [role="button"], [data-interactive]'

const isControl = (target: EventTarget) => target instanceof Element && target.closest(INTERACTIVE) !== null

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

export function Player({ data, sample = false, initialStory, initialPaused = false, stories = STORIES, onClose, onStartOver }: PlayerProps) {
  const playable = useMemo(() => playableStories(stories, data), [stories, data])
  const themes = useMemo(() => resolveThemes(playable.map((story) => story.theme)), [playable])
  const count = playable.length
  const [position, setPosition] = useState<Position>(() => ({
    index: Math.max(0, playable.findIndex((story) => story.id === initialStory)),
    epoch: 0,
    from: null,
  }))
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
  // A story control only stops the advance: the story's own animation keeps playing.
  const advancing = playing && !waiting && !isVisitHeld(heldVisit, position)
  const current = playable[position.index]
  const duration = useMemo(() => (current ? storyDuration(current, data) : 0), [current, data])
  const theme = themes[position.index]
  const settled = settledEpoch === position.epoch

  const positionRef = useRef(position)
  const stepHandler = useRef<((direction: StepDirection) => boolean) | null>(null)
  const commit = useCallback((next: Position) => {
    if (next === positionRef.current) return
    positionRef.current = next
    stepHandler.current = null
    setPosition(next)
    setWaiting(false)
    setDownloadFailed(false)
  }, [])
  /** A next/previous from the user: the story may consume it as an internal step. */
  const go = useCallback((direction: StepDirection) => commit(advance(positionRef.current, direction, count, stepHandler.current)), [commit, count])
  const setStepHandler = useCallback((handler: ((direction: StepDirection) => boolean) | null) => {
    stepHandler.current = handler
  }, [])
  const share = useCallback(() => setSharing(true), [])

  const actions = useMemo<StoryActions>(
    () => ({
      share,
      goTo(id) {
        const index = playable.findIndex((story) => story.id === id)
        if (index >= 0) commit(jump(positionRef.current, index))
      },
      startOver: onStartOver,
      close: onClose,
    }),
    [share, playable, commit, onStartOver, onClose],
  )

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
      else commit(move(positionRef.current, 'next', count))
    })
    return () => cancelAnimationFrame(frame)
  }, [advancing, current, duration, position, count, commit])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (sharing || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest('input, textarea, select, [contenteditable]')) return
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
      if (key === 'ArrowRight') go('next')
      else if (key === 'ArrowLeft') go('previous')
      else if (key === 'Escape') onClose()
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

  // Tap, hold and swipe down share one press.
  const stage = useRef<HTMLDivElement>(null)
  const press = useRef<{ pointerId: number; x: number; y: number; timer: number; held: boolean; dragging: boolean } | null>(null)
  function endPress() {
    const started = press.current
    if (!started) return
    clearTimeout(started.timer)
    press.current = null
    setHeld(false)
    stage.current?.style.removeProperty('--drag')
    stage.current?.removeAttribute('data-dragging')
  }
  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return
    if (event.target instanceof Element && event.target.closest(INTERACTIVE)) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const timer = window.setTimeout(() => {
      if (!press.current || press.current.dragging) return
      press.current.held = true
      setHeld(true)
    }, HOLD_MS)
    press.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, timer, held: false, dragging: false }
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const started = press.current
    if (!started || started.pointerId !== event.pointerId) return
    const dy = event.clientY - started.y
    if (!started.dragging && Math.hypot(event.clientX - started.x, dy) > DRAG_SLOP) {
      started.dragging = true
      event.currentTarget.setAttribute('data-dragging', '')
    }
    if (started.dragging) event.currentTarget.style.setProperty('--drag', `${Math.max(0, dy)}px`)
  }
  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const started = press.current
    if (!started || started.pointerId !== event.pointerId) return
    const rect = event.currentTarget.getBoundingClientRect()
    const [dx, dy] = [event.clientX - started.x, event.clientY - started.y]
    endPress()
    if (started.dragging) {
      if (isCloseSwipe(dx, dy)) onClose()
      return
    }
    if (started.held) return
    const direction = tapMove(event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height)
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
  const shareBar = current.poster !== undefined && current.shareBar !== false

  return (
    <div className="player" data-theme={theme} data-reduced-motion={reducedMotion || undefined}>
      {/* Beside the frame on wide screens, in the top chrome band where the frame is the screen. */}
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

      <div
        ref={stage}
        className="player-stage"
        data-theme={theme}
        data-playing={playing || undefined}
        data-reduced-motion={reducedMotion || undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={endPress}
        onContextMenu={(event) => {
          if (!(event.target instanceof Element && event.target.closest(INTERACTIVE))) event.preventDefault()
        }}
      >
        {mountedIndices(position, count).map((index) => (
          <Slot
            key={playable[index].id}
            story={playable[index]}
            theme={themes[index]}
            data={data}
            label={`${index + 1} de ${count}: ${playable[index].title}`}
            active={index === position.index}
            roll={rollOf(index, position)}
            playing={playing}
            reducedMotion={reducedMotion}
            epoch={index === position.index ? position.epoch : -1}
            setWaiting={setWaiting}
            onControl={onControl}
            onSettled={onSettled}
            setStepHandler={setStepHandler}
            actions={actions}
          />
        ))}

        <p className="visually-hidden" aria-live="polite">
          {current.describe(data)}
        </p>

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

          {shareBar && (
            <div className="player-share" data-shown={settled || undefined} inert={!settled}>
              {downloadFailed && (
                <p className="player-share-error" role="alert">
                  No se pudo crear la imagen. Probá de nuevo.
                </p>
              )}
              <button type="button" className="player-share-button" onClick={share}>
                Compartir
              </button>
              <button type="button" className="player-download" aria-label="Descargar imagen" onClick={download}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />
                </svg>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Beside the stage, not inside it: a press on the sheet must not reach the tap zones. */}
      <ShareSheet story={sharing ? current : null} theme={theme} data={data} onClose={() => setSharing(false)} />
    </div>
  )
}

interface SlotProps {
  story: StoryDefinition
  theme: string
  data: WrappedData
  label: string
  active: boolean
  roll: Roll | undefined
  playing: boolean
  reducedMotion: boolean
  epoch: number
  setWaiting(waiting: boolean): void
  /** A control inside the story was activated: the visit stops auto-advancing. */
  onControl(): void
  onSettled(epoch: number): void
  setStepHandler: StorySlotState['setStepHandler']
  actions: StoryActions
}

const Slot = memo(function Slot({ story, theme, data, label, active, roll, playing, reducedMotion, epoch, setWaiting, onControl, onSettled, setStepHandler, actions }: SlotProps) {
  const state = useMemo<StorySlotState>(
    () => ({ active, playing, reducedMotion, epoch, setWaiting, setSettled: () => onSettled(epoch), setStepHandler, actions }),
    [active, playing, reducedMotion, epoch, setWaiting, onSettled, setStepHandler, actions],
  )
  const { Component } = story
  return (
    <section
      className="player-slot"
      data-theme={theme}
      data-active={active || undefined}
      data-roll={roll}
      inert={!active}
      role="group"
      aria-roledescription="historia"
      aria-label={label}
    >
      <p className="visually-hidden">{story.describe(data)}</p>
      <StorySlotContext value={state}>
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
    </section>
  )
})
