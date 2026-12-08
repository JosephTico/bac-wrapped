import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import type { WrappedData } from '../insights/types'
import { STORIES } from '../stories/registry'
import { StorySlotContext, type StoryDefinition, type StorySlotState } from '../stories/types'
import { mountedIndices, move, playableStories, tapMove, type Move, type Position } from './sequence'
import { ShareBar } from './ShareBar'
import { usePageHidden } from './usePageHidden'
import { useReducedMotion } from './useReducedMotion'
import './player.css'

/** Presses shorter than this are taps; longer ones only pause while held. */
const HOLD_MS = 250

/** Targets that keep their own pointer and key behaviour inside the stage. */
const INTERACTIVE = 'a[href], button, input, select, textarea, label, summary, [role="button"], [data-interactive]'

interface PlayerProps {
  data: WrappedData
  stories?: readonly StoryDefinition[]
  onClose(): void
}

export function Player({ data, stories = STORIES, onClose }: PlayerProps) {
  const playable = useMemo(() => playableStories(stories, data), [stories, data])
  const count = playable.length
  const [position, setPosition] = useState<Position>({ index: 0, epoch: 0 })
  const [userPaused, setUserPaused] = useState(false)
  const [held, setHeld] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const hidden = usePageHidden()
  const reducedMotion = useReducedMotion()

  const playing = !userPaused && !held && !hidden && !sharing
  const advancing = playing && !waiting
  const current = playable[position.index]

  const go = useCallback(
    (direction: Move) => {
      setPosition((p) => move(p, direction, count))
      setWaiting(false)
    },
    [count],
  )

  // Auto-advance clock. Fills are written directly to skip a render per frame.
  const elapsed = useRef(0)
  const progressBar = useRef<HTMLDivElement>(null)
  const fillAt = (index: number) => progressBar.current?.children[index]?.firstElementChild as HTMLElement | undefined
  useLayoutEffect(() => {
    elapsed.current = 0
    for (let index = 0; index < count; index++) {
      const fill = fillAt(index)
      if (fill) fill.style.transform = `scaleX(${index < position.index ? 1 : 0})`
    }
  }, [position, count])
  useEffect(() => {
    if (!advancing || !current) return
    const total = current.duration * 1000
    const fill = fillAt(position.index)
    let last = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      elapsed.current += now - last
      last = now
      const progress = Math.min(1, elapsed.current / total)
      if (fill) fill.style.transform = `scaleX(${progress})`
      if (progress < 1) frame = requestAnimationFrame(tick)
      else go('next')
    })
    return () => cancelAnimationFrame(frame)
  }, [advancing, current, position, go])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest('input, textarea, select, [contenteditable]')) return
      if (event.key === 'ArrowRight') go('next')
      else if (event.key === 'ArrowLeft') go('previous')
      else if (event.key === 'Escape') onClose()
      else if (event.key === ' ' && !target?.closest(INTERACTIVE)) {
        event.preventDefault()
        setUserPaused((paused) => !paused)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [go, onClose])

  // Land keyboard and screen reader users inside the player, not on the unmounted trigger.
  const pauseButton = useRef<HTMLButtonElement>(null)
  useEffect(() => pauseButton.current?.focus({ preventScroll: true }), [])

  const press = useRef<{ pointerId: number; at: number } | null>(null)
  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return
    if (event.target instanceof Element && event.target.closest(INTERACTIVE)) return
    event.currentTarget.setPointerCapture(event.pointerId)
    press.current = { pointerId: event.pointerId, at: event.timeStamp }
    setHeld(true)
  }
  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const started = press.current
    if (!started || started.pointerId !== event.pointerId) return
    press.current = null
    setHeld(false)
    if (event.timeStamp - started.at >= HOLD_MS) return
    const rect = event.currentTarget.getBoundingClientRect()
    go(tapMove(event.clientX - rect.left, rect.width))
  }
  function onPointerCancel() {
    press.current = null
    setHeld(false)
  }

  if (!current) return null

  return (
    <div className="player">
      <div
        className="player-stage"
        data-theme={current.theme}
        data-held={held || undefined}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onContextMenu={(event) => {
          if (!(event.target instanceof Element && event.target.closest(INTERACTIVE))) event.preventDefault()
        }}
      >
        {mountedIndices(position.index, count).map((index) => (
          <Slot
            key={playable[index].id}
            story={playable[index]}
            data={data}
            label={`${index + 1} de ${count}`}
            active={index === position.index}
            playing={playing}
            reducedMotion={reducedMotion}
            epoch={index === position.index ? position.epoch : -1}
            setWaiting={setWaiting}
          />
        ))}

        <p className="visually-hidden" role="status">
          {current.describe(data)}
        </p>

        <div className="player-chrome">
          <div ref={progressBar} className="player-progress" aria-hidden="true">
            {playable.map((story) => (
              <span key={story.id} className="player-segment">
                <span className="player-fill" />
              </span>
            ))}
          </div>
          <div className="player-actions">
            <button type="button" className="visually-hidden-focusable player-share-button" onClick={() => go('previous')}>
              Anterior
            </button>
            <button type="button" className="visually-hidden-focusable player-share-button" onClick={() => go('next')}>
              Siguiente
            </button>
            <button
              ref={pauseButton}
              type="button"
              className="player-icon-button"
              aria-label={userPaused ? 'Seguir' : 'Pausar'}
              onClick={() => setUserPaused((paused) => !paused)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {userPaused ? <path d="M8 5v14l11-7z" /> : <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />}
              </svg>
            </button>
            <button type="button" className="player-icon-button" aria-label="Cerrar" onClick={onClose}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
        </div>

        {current.poster && <ShareBar key={current.id} story={current} data={data} onBusyChange={setSharing} />}
      </div>
    </div>
  )
}

interface SlotProps extends Omit<StorySlotState, 'epoch'> {
  story: StoryDefinition
  data: WrappedData
  label: string
  epoch: number
}

const Slot = memo(function Slot({ story, data, label, active, playing, reducedMotion, epoch, setWaiting }: SlotProps) {
  const state = useMemo<StorySlotState>(
    () => ({ active, playing, reducedMotion, epoch, setWaiting }),
    [active, playing, reducedMotion, epoch, setWaiting],
  )
  const { Component } = story
  return (
    <section
      className="player-slot"
      data-theme={story.theme}
      data-active={active || undefined}
      inert={!active}
      aria-roledescription="historia"
      aria-label={label}
    >
      <StorySlotContext value={state}>
        <div className="player-story" aria-hidden={story.interactive ? undefined : true}>
          <Component data={data} />
        </div>
      </StorySlotContext>
    </section>
  )
})
