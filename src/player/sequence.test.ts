import { describe, expect, it } from 'vitest'
import { sampleWrapped } from '../sample/wrapped'
import type { StoryDefinition } from '../stories/types'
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
} from './sequence'

function story(id: StoryDefinition['id'], overrides: Partial<StoryDefinition> = {}): StoryDefinition {
  return { id, title: id, duration: 5, theme: 'fluor', available: () => true, describe: () => id, Component: () => null, ...overrides }
}

describe('playableStories', () => {
  it('drops unavailable stories and keeps order', () => {
    const stories = [story('cover'), story('purchases', { available: () => false }), story('total-spent')]
    expect(playableStories(stories, sampleWrapped).map((s) => s.id)).toEqual(['cover', 'total-spent'])
  })

  it('drops a story its own rule skips although its data exists', () => {
    const stories = [story('cover'), story('top-merchants', { skip: () => true }), story('regular', { skip: () => false })]
    expect(playableStories(stories, sampleWrapped).map((s) => s.id)).toEqual(['cover', 'regular'])
  })
})

describe('storyDuration', () => {
  it('returns a fixed duration as it is', () => {
    expect(storyDuration({ duration: 8 }, sampleWrapped)).toBe(8)
  })

  it('asks a story whose length depends on the data', () => {
    // Ten seconds plus half a second for each month past the sixth.
    const duration = (data: typeof sampleWrapped) => 10 + 0.5 * Math.max(0, data.coverage.months - 6)
    const year = { ...sampleWrapped, coverage: { ...sampleWrapped.coverage, months: 12 } }
    const quarter = { ...sampleWrapped, coverage: { ...sampleWrapped.coverage, months: 3 } }
    expect(storyDuration({ duration }, year)).toBe(13)
    expect(storyDuration({ duration }, quarter)).toBe(10)
  })

  it('keeps a story that never advances infinite', () => {
    expect(storyDuration({ duration: Infinity }, sampleWrapped)).toBe(Infinity)
    expect(storyDuration({ duration: () => Infinity }, sampleWrapped)).toBe(Infinity)
  })
})

describe('resolveThemes', () => {
  it('keeps themes that already differ from their neighbour', () => {
    expect(resolveThemes(['fluor', 'cobalt', 'tomato'])).toEqual(['fluor', 'cobalt', 'tomato'])
  })

  it('moves a clashing story to the next theme in the cycle', () => {
    expect(resolveThemes(['cobalt', 'cobalt', 'night'])).toEqual(['cobalt', 'tomato', 'night'])
  })

  it('skips a candidate that would clash with the story after it', () => {
    // After cobalt comes tomato, which the next story already uses.
    expect(resolveThemes(['cobalt', 'cobalt', 'tomato'])).toEqual(['cobalt', 'mandarin', 'tomato'])
  })

  it('compares against the theme actually shown before, not the declared one', () => {
    // The second fluor becomes cobalt, so the third is free to stay fluor.
    expect(resolveThemes(['fluor', 'fluor', 'fluor'])).toEqual(['fluor', 'cobalt', 'fluor'])
  })

  it('wraps around the cycle and replaces a theme outside it', () => {
    expect(resolveThemes(['guava', 'guava'])).toEqual(['guava', 'fluor'])
    expect(resolveThemes(['night', 'night', 'fluor'])).toEqual(['night', 'cobalt', 'fluor'])
  })
})

describe('move', () => {
  it('advances, bumps the epoch and remembers where it came from', () => {
    expect(move({ index: 0, epoch: 0, from: null }, 'next', 3)).toEqual({ index: 1, epoch: 1, from: 0 })
  })

  it('stays on the last story', () => {
    const last = { index: 2, epoch: 4, from: 1 }
    expect(move(last, 'next', 3)).toBe(last)
  })

  it('goes back one story', () => {
    expect(move({ index: 2, epoch: 4, from: 1 }, 'previous', 3)).toEqual({ index: 1, epoch: 5, from: 2 })
  })

  it('restarts the first story on previous, without a roll', () => {
    expect(move({ index: 0, epoch: 7, from: 1 }, 'previous', 3)).toEqual({ index: 0, epoch: 8, from: null })
  })
})

describe('advance', () => {
  const start = { index: 1, epoch: 3, from: 0 }

  it('leaves the position alone while the story consumes the step', () => {
    expect(advance(start, 'next', 3, () => true)).toBe(start)
  })

  it('moves once the story has no step left, and without a handler', () => {
    expect(advance(start, 'next', 3, () => false)).toEqual({ index: 2, epoch: 4, from: 1 })
    expect(advance(start, 'next', 3, null)).toEqual({ index: 2, epoch: 4, from: 1 })
  })

  it('walks a story with two internal steps before leaving it, in both directions', () => {
    let shown = 0
    const step = (direction: 'next' | 'previous') => {
      const next = shown + (direction === 'next' ? 1 : -1)
      if (next < 0 || next > 2) return false
      shown = next
      return true
    }
    let position: Position = start
    position = advance(position, 'next', 3, step)
    position = advance(position, 'next', 3, step)
    expect([position.index, shown]).toEqual([1, 2])
    position = advance(position, 'previous', 3, step)
    expect([position.index, shown]).toEqual([1, 1])
    position = advance(position, 'next', 3, step)
    position = advance(position, 'next', 3, step)
    expect([position.index, shown]).toEqual([2, 2])
  })
})

describe('isVisitHeld', () => {
  const visit = { index: 1, epoch: 3, from: 0 }
  // What the player stores when a control inside the story is activated.
  const hold = visit.epoch

  it('holds the visit in which a story control was activated', () => {
    expect(isVisitHeld(hold, visit)).toBe(true)
    expect(isVisitHeld(null, visit)).toBe(false)
  })

  it('keeps holding while the story consumes next and previous as its own steps', () => {
    expect(isVisitHeld(hold, advance(visit, 'next', 3, () => true))).toBe(true)
  })

  it('releases on any move to another story', () => {
    expect(isVisitHeld(hold, advance(visit, 'next', 3, null))).toBe(false)
    expect(isVisitHeld(hold, move(visit, 'previous', 3))).toBe(false)
    expect(isVisitHeld(hold, jump(visit, 2))).toBe(false)
  })

  it('runs again on a new visit to the same story', () => {
    const left = move(visit, 'next', 3)
    const back = move(left, 'previous', 3)
    expect(back.index).toBe(visit.index)
    expect(isVisitHeld(hold, back)).toBe(false)
    expect(isVisitHeld(hold, jump(visit, visit.index))).toBe(false)
  })

  it('stays held on the last story, where next has nowhere to go', () => {
    const last = { index: 2, epoch: 9, from: 1 }
    expect(isVisitHeld(last.epoch, move(last, 'next', 3))).toBe(true)
  })
})

describe('rollOf', () => {
  it('rolls both panels upward going forward and downward going back', () => {
    const forward = { index: 2, epoch: 1, from: 1 }
    expect([rollOf(2, forward), rollOf(1, forward), rollOf(3, forward)]).toEqual(['in-up', 'out-up', undefined])
    const back = { index: 1, epoch: 2, from: 2 }
    expect([rollOf(1, back), rollOf(2, back)]).toEqual(['in-down', 'out-down'])
  })

  it('does not roll on a restart', () => {
    expect(rollOf(0, { index: 0, epoch: 3, from: null })).toBeUndefined()
  })

  it('rolls downward on a jump back to the start', () => {
    const position = jump({ index: 5, epoch: 9, from: 4 }, 0)
    expect(position).toEqual({ index: 0, epoch: 10, from: 5 })
    expect([rollOf(0, position), rollOf(5, position)]).toEqual(['in-down', 'out-down'])
  })
})

describe('mountedIndices', () => {
  it('keeps the current story and its neighbours', () => {
    expect(mountedIndices({ index: 3, from: 2 }, 10)).toEqual([2, 3, 4])
  })

  it('clips at both ends', () => {
    expect(mountedIndices({ index: 0, from: null }, 10)).toEqual([0, 1])
    expect(mountedIndices({ index: 9, from: 8 }, 10)).toEqual([8, 9])
    expect(mountedIndices({ index: 0, from: null }, 1)).toEqual([0])
  })

  it('keeps the story rolling away after a jump', () => {
    expect(mountedIndices({ index: 0, from: 7 }, 10)).toEqual([0, 1, 7])
  })
})

describe('tapMove', () => {
  it('sends the first 30% back and the rest forward', () => {
    expect(tapMove(89, 400, 300, 800)).toBe('previous')
    expect(tapMove(90, 400, 300, 800)).toBe('next')
    expect(tapMove(299, 400, 300, 800)).toBe('next')
  })

  it('ignores taps in the chrome band and the share band', () => {
    expect(tapMove(200, 80, 300, 800)).toBeNull()
    expect(tapMove(200, 700, 300, 800)).toBeNull()
    expect(tapMove(200, 88, 300, 800)).toBe('next')
  })
})

describe('isCloseSwipe', () => {
  it('needs a long, mostly vertical, downward drag', () => {
    expect(isCloseSwipe(10, 140)).toBe(true)
    expect(isCloseSwipe(10, 60)).toBe(false)
    expect(isCloseSwipe(120, 140)).toBe(false)
    expect(isCloseSwipe(0, -200)).toBe(false)
  })
})
