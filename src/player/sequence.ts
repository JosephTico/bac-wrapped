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
  /** Bumped on every move, restarts included; drives `StorySlotState.epoch`. */
  epoch: number
  /** The story being rolled away from, or null when nothing rolls (first story, restart). */
  from: number | null
}

export type Move = StepDirection

/**
 * `next` on the last story stays put; `previous` on the first restarts it.
 */
export function move(position: Position, direction: Move, count: number): Position {
  if (direction === 'next') {
    return position.index < count - 1 ? { index: position.index + 1, epoch: position.epoch + 1, from: position.index } : position
  }
  const index = Math.max(0, position.index - 1)
  return { index, epoch: position.epoch + 1, from: index === position.index ? null : position.index }
}

/** A jump to any story; rolls up when it lies ahead and down when it lies behind. */
export function jump(position: Position, index: number): Position {
  return { index, epoch: position.epoch + 1, from: index === position.index ? null : position.index }
}

/**
 * A next/previous from the user. The current story sees it first through
 * `step` (its `onStep`); when it consumes it the position does not change.
 */
export function advance(position: Position, direction: Move, count: number, step?: ((direction: Move) => boolean) | null): Position {
  return step?.(direction) ? position : move(position, direction, count)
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

/** How a story's panel moves in the roll between two positions, if at all. */
export type Roll = 'in-up' | 'out-up' | 'in-down' | 'out-down'

export function rollOf(index: number, position: Position): Roll | undefined {
  if (position.from === null) return undefined
  const side = position.index > position.from ? 'up' : 'down'
  if (index === position.index) return `in-${side}`
  if (index === position.from) return `out-${side}`
  return undefined
}

/** Indices kept mounted: the current story, its neighbours and the one rolling away. */
export function mountedIndices(position: Pick<Position, 'index' | 'from'>, count: number): number[] {
  const wanted = new Set([position.index - 1, position.index, position.index + 1])
  if (position.from !== null) wanted.add(position.from)
  return [...wanted].filter((i) => i >= 0 && i < count).sort((a, b) => a - b)
}

/** The tap zones: y 11–86% of the frame; the inline-start 30% goes back, the rest forward. */
export function tapMove(x: number, y: number, width: number, height: number): Move | null {
  if (y < height * 0.11 || y > height * 0.86) return null
  return x < width * 0.3 ? 'previous' : 'next'
}

/** A downward drag long and steep enough to close the player. */
export function isCloseSwipe(dx: number, dy: number): boolean {
  return dy > 96 && dy > Math.abs(dx) * 1.5
}
