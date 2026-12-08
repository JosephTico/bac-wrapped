import type { WrappedData } from '../insights/types'
import type { StepDirection, StoryDefinition } from '../stories/types'

/** The stories that play for this data, in registry order. */
export function playableStories(stories: readonly StoryDefinition[], data: WrappedData): StoryDefinition[] {
  return stories.filter((story) => story.available(data) && !story.skip?.(data))
}

/** Seconds a story stays on screen for this data. `Infinity` never advances. */
export function storyDuration(story: Pick<StoryDefinition, 'duration'>, data: WrappedData): number {
  return typeof story.duration === 'function' ? story.duration(data) : story.duration
}

/** The order a clashing theme looks for a replacement in. */
export const THEME_CYCLE = ['fluor', 'cobalt', 'tomato', 'mandarin', 'jade', 'guava'] as const

/**
 * The theme each story is shown in. A story whose theme equals the one shown
 * before it (the stories between them were skipped) takes the next theme in
 * `THEME_CYCLE` that differs from both of its neighbours.
 */
export function resolveThemes(themes: readonly string[]): string[] {
  const shown: string[] = []
  themes.forEach((theme, index) => {
    const before = shown[index - 1]
    if (theme !== before) {
      shown.push(theme)
      return
    }
    const after = themes[index + 1]
    const start = THEME_CYCLE.indexOf(theme as (typeof THEME_CYCLE)[number])
    const replacement = THEME_CYCLE.map((_, offset) => THEME_CYCLE[(start + 1 + offset) % THEME_CYCLE.length]).find(
      (candidate) => candidate !== before && candidate !== after,
    )
    shown.push(replacement ?? theme)
  })
  return shown
}

export interface Position {
  index: number
  /** Bumped on every visit, restarts included; drives `StorySlotState.epoch`. */
  epoch: number
}

export type Move = StepDirection

/** A new visit: to another story, or the same one again from its start. */
export function visit(position: Position, index: number): Position {
  return { index, epoch: position.epoch + 1 }
}

/**
 * The story a next/previous goes to. `next` on the last story goes nowhere
 * (null); `previous` on the first returns the first, which restarts it.
 */
export function stepTarget(index: number, direction: Move, count: number): number | null {
  if (direction === 'next') return index < count - 1 ? index + 1 : null
  return Math.max(0, index - 1)
}

/*
 * The feed: one full-frame panel per story, side by side in a horizontal
 * scroller. `offset` is the scroller's `scrollLeft` and `width` one panel's
 * width, in px.
 */

/** Rounding noise in `scrollLeft`, as a fraction of a panel, that still counts as aligned. */
const ALIGNED = 0.002

const clampIndex = (index: number, count: number) => Math.min(Math.max(index, 0), count - 1)

/** The story more than half in view: the one that plays. */
export function indexAt(offset: number, width: number, count: number): number {
  return width > 0 ? clampIndex(Math.round(offset / width), count) : 0
}

/** True when one panel fills the scrollport exactly: the scroller has landed on a story. */
export function isAligned(offset: number, width: number): boolean {
  if (width <= 0) return true
  const at = offset / width
  return Math.abs(at - Math.round(at)) < ALIGNED
}

/** Every panel with some part in view: one when aligned, two mid-turn. */
export function panelsInView(offset: number, width: number, count: number): number[] {
  if (width <= 0) return [0]
  const at = offset / width
  const first = clampIndex(Math.floor(at + ALIGNED), count)
  const last = clampIndex(Math.ceil(at - ALIGNED), count)
  return first === last ? [first] : [first, last]
}

/** The `scrollLeft` that lands on a story. */
export function offsetOf(index: number, width: number): number {
  return index * width
}

/**
 * The visit a story control holds: the `epoch` of the position in which the
 * person activated a control inside the story, or null. While it matches
 * the current position the auto-advance clock stays stopped; every move
 * bumps the epoch, so leaving and coming back is a fresh visit that runs.
 */
export type VisitHold = number | null

export function isVisitHeld(hold: VisitHold, position: Position): boolean {
  return hold === position.epoch
}

/** Stories whose content is mounted: the one playing and its neighbours. The rest paint their ground only. */
export function mountedIndices(index: number, count: number): number[] {
  return [index - 1, index, index + 1].filter((i) => i >= 0 && i < count)
}

/** The tap zones: y 11–86% of the frame; the inline-start 30% goes back, the rest forward. */
export function tapMove(x: number, y: number, width: number, height: number): Move | null {
  if (y < height * 0.11 || y > height * 0.86) return null
  return x < width * 0.3 ? 'previous' : 'next'
}
