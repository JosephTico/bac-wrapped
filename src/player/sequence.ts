import type { WrappedData } from '../insights/types'
import type { StoryDefinition } from '../stories/types'

/** The stories that play for this data, in registry order. */
export function playableStories(stories: readonly StoryDefinition[], data: WrappedData): StoryDefinition[] {
  return stories.filter((story) => story.available(data))
}

export interface Position {
  index: number
  /** Bumped on every move, restarts included; drives `StorySlotState.epoch`. */
  epoch: number
}

export type Move = 'next' | 'previous'

/**
 * `next` on the last story stays put (the player then stops); `previous` on
 * the first story restarts it.
 */
export function move(position: Position, direction: Move, count: number): Position {
  if (direction === 'next') {
    return position.index < count - 1 ? { index: position.index + 1, epoch: position.epoch + 1 } : position
  }
  return { index: Math.max(0, position.index - 1), epoch: position.epoch + 1 }
}

/** Indices kept mounted: the current story and its neighbours. */
export function mountedIndices(index: number, count: number): number[] {
  return [index - 1, index, index + 1].filter((i) => i >= 0 && i < count)
}

/** Which side of the stage a tap at `x` (px from the stage's inline start) falls on. */
export function tapMove(x: number, width: number): Move {
  return x < width / 3 ? 'previous' : 'next'
}
