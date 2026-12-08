/**
 * Story contract. A story is a `StoryDefinition` listed in `registry.ts`;
 * the player mounts its `Component` inside a 9:16 slot and drives it.
 *
 * Authoring rules:
 * - The slot is a size container (`container-type: size`). Size type and
 *   layout with `cqi` / `cqb` or the design tokens, never the viewport.
 * - Read colours, type and motion from the tokens in `src/styles/tokens.css`;
 *   the slot carries `data-theme={definition.theme}`.
 * - Put every entrance in the timeline from `useStory()`. The player starts,
 *   pauses, restarts and, under reduced motion, jumps it to its end, so the
 *   end state must be the complete, readable composition.
 * - Native controls (`button`, `a`, `input`, `select`, `label`) and anything
 *   inside `[data-interactive]` receive taps and keys without navigating.
 * - Layout per story, as in `cover/`: `index.ts` exports the definition,
 *   the component lives in its own `.tsx` (Fast Refresh), shared copy in a
 *   plain module so `describe` and `poster` reuse the component's text.
 */

import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { createContext, useContext, useEffect, useLayoutEffect, useRef, type ComponentType, type RefObject } from 'react'
import type { WrappedData } from '../insights/types'
import type { Poster } from '../share/poster'
import type { StoryId } from './ids'

gsap.registerPlugin(useGSAP)

export interface StoryProps {
  data: WrappedData
}

export interface StoryDefinition {
  id: StoryId
  /** Seconds the story stays on screen before auto-advancing. */
  duration: number
  /**
   * A `[data-theme]` palette from `tokens.css`: `ticket`, `fluor`, `tomato`,
   * `cobalt`, `mandarin`, `guava`, `jade` or `night`.
   */
  theme: string
  /** False when `data` cannot support the story; the player skips it. */
  available(data: WrappedData): boolean
  /**
   * The story's full text as one or more plain Spanish sentences, every
   * figure included. Assistive tech reads it in place of the visuals, and
   * sharing uses it as the share text. Called only when `available` is true.
   */
  describe(data: WrappedData): string
  Component: ComponentType<StoryProps>
  /**
   * The story's controls are meant to be operated by assistive tech too
   * (a quiz, a card to flip). When unset, the player hides the visual layer
   * from assistive tech and exposes `describe()` alone.
   */
  interactive?: boolean
  /**
   * Draws the share image on a 1080×1920 surface. Share and download controls
   * appear only on stories that define it. Called only when `available` is true.
   */
  poster?(poster: Poster, data: WrappedData): void | Promise<void>
}

/** What the player tells the story slot it renders. Internal to the player. */
export interface StorySlotState {
  /** The story is on screen. Neighbours stay mounted but inactive. */
  active: boolean
  /** False while held, paused or with the tab hidden. */
  playing: boolean
  reducedMotion: boolean
  /** Changes every time the story becomes current, including a restart. */
  epoch: number
  /** Stops or resumes the auto-advance clock. Ignored unless `active`. */
  setWaiting(waiting: boolean): void
}

export const StorySlotContext = createContext<StorySlotState | null>(null)

export interface UseStoryOptions {
  /**
   * While true and the story is current, the progress bar stops and the
   * player does not auto-advance: use it while the story waits for the user
   * (an unanswered quiz). The clock resumes where it stopped once it turns
   * false. Tap, keyboard and hold navigation keep working.
   */
  waiting?: boolean
  /** Rebuild the timeline when these change. */
  dependencies?: unknown[]
}

export interface StoryRuntime {
  /** Attach to the story's root element; `build` selectors are scoped to it. */
  scope: RefObject<HTMLDivElement | null>
  active: boolean
  reducedMotion: boolean
  /** The current timeline, or null before the first layout. */
  timeline(): gsap.core.Timeline | null
  /**
   * Wraps an event handler so tweens it creates are reverted with the story.
   * Check `reducedMotion` in the handler and `progress(1)` instead of playing.
   */
  contextSafe<T extends (...args: never[]) => unknown>(fn: T): T
}

/**
 * The story's animation runtime. `build` receives a paused timeline to fill
 * with tweens (scoped to `scope`); the player owns playback:
 * - becomes current: plays from the start, or jumps to the end under reduced motion;
 * - held, paused or tab hidden: pauses; released: resumes;
 * - no longer current: returns to the start, so revisiting replays it.
 *
 * ```tsx
 * function Total({ data }: StoryProps) {
 *   const { scope } = useStory((tl) => {
 *     tl.from('[data-line]', { yPercent: 100, opacity: 0, stagger: 0.12 })
 *   })
 *   return <div ref={scope}>…</div>
 * }
 * ```
 */
export function useStory(build?: (timeline: gsap.core.Timeline) => void, options: UseStoryOptions = {}): StoryRuntime {
  const slot = useContext(StorySlotContext)
  if (!slot) throw new Error('useStory() must run inside the story player')
  const { active, playing, reducedMotion, epoch, setWaiting } = slot
  const waiting = options.waiting ?? false

  const scope = useRef<HTMLDivElement>(null)
  const timelineRef = useRef<gsap.core.Timeline | null>(null)
  const stateRef = useRef(slot)
  // Declared before useGSAP so the build sees the latest slot state.
  useLayoutEffect(() => {
    stateRef.current = slot
  })

  const { contextSafe } = useGSAP(
    () => {
      const timeline = gsap.timeline({ paused: true })
      build?.(timeline)
      timelineRef.current = timeline
      settle(timeline, stateRef.current, true)
      return () => {
        timelineRef.current = null
      }
    },
    { scope, dependencies: options.dependencies ?? [], revertOnUpdate: true },
  )

  // Start or reset on activation; `epoch` makes a restart of the same story count.
  const startKey = active ? epoch : -1
  useLayoutEffect(() => {
    const timeline = timelineRef.current
    if (timeline) settle(timeline, stateRef.current, true)
  }, [startKey, reducedMotion])

  useLayoutEffect(() => {
    const timeline = timelineRef.current
    if (timeline) settle(timeline, stateRef.current, false)
  }, [playing])

  useEffect(() => {
    if (active) setWaiting(waiting)
  }, [active, epoch, waiting, setWaiting])

  return {
    scope,
    active,
    reducedMotion,
    timeline: () => timelineRef.current,
    contextSafe: contextSafe as StoryRuntime['contextSafe'],
  }
}

function settle(timeline: gsap.core.Timeline, state: StorySlotState, restart: boolean): void {
  if (!state.active) {
    timeline.pause(0)
  } else if (state.reducedMotion) {
    timeline.progress(1).pause()
  } else if (restart) {
    timeline.pause(0)
    if (state.playing) timeline.play()
  } else if (state.playing) {
    timeline.resume()
  } else {
    timeline.pause()
  }
}
