/**
 * Story contract. A story is a folder under `src/stories/` whose `index.ts`
 * default-exports a `StoryDefinition`; `registry.ts` discovers it. The player
 * mounts its `Component` inside the story frame and drives it.
 *
 * Authoring rules:
 * - The frame is a size container (`container-type: size`). Size type and
 *   layout with `cqi` / `cqb` or the `--story-*` tokens, never the viewport.
 * - Read colours, type and motion from `src/styles/tokens.css`; the frame
 *   carries the story's `[data-theme]`.
 * - Build with the kit (`src/stories/kit`): `useStoryTimeline` gives the
 *   standard teaser → reveal → settle timeline and calls `useStory` for you.
 *   The player starts, pauses and restarts the timeline and, under reduced
 *   motion, jumps it to its end, so the end state must be the complete,
 *   readable composition.
 * - Native controls (`button`, `a`, `input`, `select`, `label`) and anything
 *   inside `[data-interactive]` receive taps and keys without navigating.
 * - Folder layout, as in `purchases/`: `index.ts` (definition, default
 *   export), `<Name>.tsx` (component), `copy.ts` (strings shared by the
 *   component, `describe` and `poster`), `poster.ts`, `<name>.css`.
 */

import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { createContext, useContext, useEffect, useLayoutEffect, useRef, type ComponentType, type RefObject } from 'react'
import type { WrappedData } from '../insights/types'
import type { Poster, PosterOptions } from '../share/poster'
import type { Shown } from '../share/shown'
import type { StoryId } from './ids'

gsap.registerPlugin(useGSAP)

export interface StoryProps {
  data: WrappedData
}

/** A tap, key or button that asks for the next or the previous thing. */
export type StepDirection = 'next' | 'previous'

export interface StoryDefinition {
  id: StoryId
  /** Short name read after the position: `3 de 21: Total gastado`. */
  title: string
  /**
   * Seconds of the story's own length, counted from the story becoming
   * current: its animations and the time to read it. A number, or a function
   * of the data when the length depends on it (one more stop, one more
   * board). The player resolves it once per story and stays a finale longer
   * before it moves on. `Infinity` for a story that never advances (`cover`,
   * `summary`).
   */
  duration: number | ((data: WrappedData) => number)
  /**
   * A `[data-theme]` palette from `tokens.css`: `fluor`, `tomato`, `cobalt`,
   * `mandarin`, `guava`, `jade` or `night`. The player may swap it when the
   * story lands next to one with the same theme (`resolveThemes`).
   */
  theme: string
  /** False when the data the story reads is missing; the player skips it. */
  available(data: WrappedData): boolean
  /**
   * A storyboard rule that skips the story although its data exists
   * (`top-merchants` with fewer than three merchants). Called only when
   * `available` is true.
   */
  skip?(data: WrappedData): boolean
  /**
   * The story's text alternative: plain Spanish sentences with every figure,
   * read by assistive tech in place of the visuals. Called only when the
   * story plays. The share sheet passes `shown` to describe the poster it
   * previews: what its switches hide is left out by the poster's own rules.
   * Without it the story on screen is described, sums and names included.
   */
  describe(data: WrappedData, shown?: Shown): string
  Component: ComponentType<StoryProps>
  /**
   * The story has controls of its own (a quiz, a card to turn). When unset,
   * the player hides the visual layer from assistive tech and exposes
   * `describe()` alone.
   */
  interactive?: boolean
  /**
   * Draws the share image on the 1080×1920 poster. `options` carries the
   * share sheet's switches; print amounts through `poster.money()` and
   * people's names through `poster.name()` so the switches mask them.
   */
  poster?(poster: Poster, data: WrappedData, options: PosterOptions): void | Promise<void>
  /**
   * False hides the player's share bar: `cover` has none, `summary` brings
   * its own buttons (`useStory().actions.share()`). `S` still shares.
   */
  shareBar?: boolean
  /** The poster prints text the user typed; the share sheet adds `Ocultar descripciones`. */
  hidesDescriptions?: boolean
  /**
   * The poster prints names of people. The share sheet adds `Mostrar
   * nombres`, off by default: `options.hideNames` is true until the user
   * turns it on.
   */
  hidesNames?: boolean
  /**
   * The amounts are private by default (pay, deductions). The amount switch
   * reads `Mostrar montos` and starts off: `options.hideAmounts` is true
   * until the user turns it on. Other stories keep `Ocultar montos`, off.
   */
  privateAmounts?: boolean
}

/** What a story can ask the player to do. */
export interface StoryActions {
  /** Opens the share sheet for this story. */
  share(): void
  /** Turns to another story (`summary`'s `Ver de nuevo` goes to `cover`). */
  goTo(id: StoryId): void
  /** Back to the upload page with the file list cleared. */
  startOver(): void
  close(): void
}

/** What the player tells the story frame it renders. Internal to the player. */
export interface StorySlotState {
  /**
   * The story is the settled one, the one being visited. The player changes
   * it only where the feed lands, so a neighbour turning into view is not
   * active and shows its start, and a turn that comes back is the same visit.
   */
  active: boolean
  /** False while held, paused, sharing or with the tab hidden. */
  playing: boolean
  reducedMotion: boolean
  /** Changes every time the story becomes current, including a restart. */
  epoch: number
  /** Stops or resumes the auto-advance clock. Ignored unless `active`. */
  setWaiting(waiting: boolean): void
  /**
   * The person took the story's pace into their own hands without using a
   * control (a swipe between boards): the visit stops auto-advancing, as
   * after a control. Ignored unless `active`.
   */
  hold(): void
  /** The composition is final: the share bar may appear. */
  setSettled(): void
  /** Registers the story's handler for next/previous, or clears it with null. */
  setStepHandler(handler: ((direction: StepDirection) => boolean) | null): void
  actions: StoryActions
  /**
   * Set when the story plays in a reel and not in a visit (the upload page's
   * preview): out of its place in the sequence, so its teaser, which answers
   * the story before it, is left out and it starts at its reveal; and at
   * `rate` times its speed. Absent in the player.
   */
  reel?: { rate: number }
}

export const StorySlotContext = createContext<StorySlotState | null>(null)

export interface UseStoryOptions {
  /**
   * While true and the story is current, the route line stops and the
   * player does not auto-advance: use it while the story waits for the user
   * (an unanswered quiz, a card showing its back). The clock resumes where
   * it stopped once it turns false. Navigation keeps working.
   */
  waiting?: boolean
  /**
   * Internal steps. Called on every next/previous tap or key before the
   * player changes story; return true to consume it (`observations` shows
   * its next board). The clock running out never calls it: keep `waiting`
   * true while steps remain if the story must not be left by the clock.
   */
  onStep?(direction: StepDirection): boolean
  /** Rebuild the timeline when these change. */
  dependencies?: unknown[]
  /** Where the story starts when it plays in a reel, seconds. The kit sets it to the reveal of a story with a teaser. Default 0. */
  reelStart?: number
}

export interface StoryRuntime {
  /** Attach to the story's root element; `build` selectors are scoped to it. */
  scope: RefObject<HTMLDivElement | null>
  active: boolean
  playing: boolean
  reducedMotion: boolean
  actions: StoryActions
  /** The current timeline, or null before the first layout. */
  timeline(): gsap.core.Timeline | null
  /**
   * Tells the player the composition is final. Put it on the timeline at
   * `T_settle` (`tl.call(story.settled, [], 5.4)`); `useStoryTimeline` does.
   */
  settled(): void
  /**
   * Wraps an event handler so tweens it creates are reverted with the story.
   * Check `reducedMotion` in the handler and `progress(1)` instead of playing.
   */
  contextSafe<T extends (...args: never[]) => unknown>(fn: T): T
}

/**
 * When a story's own motion begins on its timeline: the start of the first
 * tween that moves anything. Sets and calls are not motion.
 */
export function firstMotion(timeline: gsap.core.Timeline): number {
  let first = Infinity
  for (const child of timeline.getChildren(false, true, true)) if (child.duration() > 0) first = Math.min(first, child.startTime())
  return Number.isFinite(first) ? first : 0
}

/**
 * The story's animation runtime. `build` receives a paused timeline to fill
 * with tweens (selectors are scoped to `scope`), plus the story's root element
 * and the `settled` callback; the player owns playback:
 * - becomes current: plays from its first motion, or jumps to the end under reduced motion.
 *   Time before the first motion is never played: a story that has arrived starts at once;
 * - held, paused, sharing or tab hidden: pauses; released: resumes;
 * - no longer current: rewound to its start; the player only lets go of a story once it is off screen.
 *
 * Most stories call `useStoryTimeline` from the kit instead of this.
 */
export function useStory(
  build?: (timeline: gsap.core.Timeline, story: { root: HTMLDivElement; settled(): void }) => void,
  options: UseStoryOptions = {},
): StoryRuntime {
  const slot = useContext(StorySlotContext)
  if (!slot) throw new Error('useStory() must run inside the story player')
  const { active, playing, reducedMotion, epoch, setWaiting, setStepHandler } = slot
  const waiting = options.waiting ?? false
  const reelStart = slot.reel ? (options.reelStart ?? 0) : null
  const rate = slot.reel?.rate ?? 1

  const scope = useRef<HTMLDivElement>(null)
  const timelineRef = useRef<gsap.core.Timeline | null>(null)
  const stateRef = useRef(slot)
  const stepRef = useRef(options.onStep)
  const playback = useRef({ reelStart, rate })
  /** The story's first motion on the timeline last built. */
  const opening = useRef(0)
  /** Where the last timeline was when it was torn down, so a rebuild carries on from there. */
  const resume = useRef<{ epoch: number; time: number } | null>(null)
  // Declared before useGSAP so the build sees the latest slot state.
  useLayoutEffect(() => {
    stateRef.current = slot
    stepRef.current = options.onStep
    playback.current = { reelStart, rate }
  })
  /** Where playback begins and how fast: a reel's own start, else the story's first motion. */
  const from = () => ({ start: playback.current.reelStart ?? opening.current, rate: playback.current.rate })

  const { contextSafe } = useGSAP(
    () => {
      const timeline = gsap.timeline({ paused: true })
      if (scope.current) build?.(timeline, { root: scope.current, settled: () => stateRef.current.setSettled() })
      timelineRef.current = timeline
      opening.current = firstMotion(timeline)
      const state = stateRef.current
      sync(timeline, state, true, from())
      // A rebuild in the middle of a story (a fitted block wrapped, a dependency changed) must not replay it.
      const before = resume.current
      if (before && before.epoch === state.epoch && state.active && !state.reducedMotion) timeline.time(before.time)
      return () => {
        resume.current = { epoch: stateRef.current.epoch, time: timeline.time() }
        timelineRef.current = null
      }
    },
    { scope, dependencies: options.dependencies ?? [], revertOnUpdate: true },
  )

  // Start on activation; `epoch` makes a restart of the same story count.
  const startKey = active ? epoch : -1
  useLayoutEffect(() => {
    const timeline = timelineRef.current
    if (timeline) sync(timeline, stateRef.current, true, from())
  }, [startKey, reducedMotion, reelStart, rate])

  useLayoutEffect(() => {
    const timeline = timelineRef.current
    if (timeline) sync(timeline, stateRef.current, false, from())
  }, [playing])

  useEffect(() => {
    if (active) setWaiting(waiting)
  }, [active, epoch, waiting, setWaiting])

  const hasSteps = options.onStep !== undefined
  useEffect(() => {
    if (!active || !hasSteps) return
    setStepHandler((direction) => stepRef.current?.(direction) ?? false)
    return () => setStepHandler(null)
  }, [active, hasSteps, setStepHandler])

  return {
    scope,
    active,
    playing,
    reducedMotion,
    actions: slot.actions,
    timeline: () => timelineRef.current,
    settled: () => stateRef.current.setSettled(),
    contextSafe: contextSafe as StoryRuntime['contextSafe'],
  }
}

function sync(timeline: gsap.core.Timeline, state: StorySlotState, restart: boolean, { start, rate }: { start: number; rate: number }): void {
  timeline.timeScale(rate)
  if (!state.active) {
    // Its start: what a turn back to it shows, so becoming active only presses play.
    timeline.pause(start)
  } else if (state.reducedMotion) {
    timeline.progress(1).pause()
  } else if (restart) {
    timeline.pause(start)
    if (state.playing) timeline.play()
  } else if (state.playing) {
    timeline.resume()
  } else {
    timeline.pause()
  }
}
