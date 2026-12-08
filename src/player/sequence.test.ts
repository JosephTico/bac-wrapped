import { describe, expect, it } from 'vitest'
import { sampleWrapped } from '../sample/wrapped'
import type { StoryDefinition } from '../stories/types'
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

describe('stepTarget', () => {
  it('goes one story forward or back', () => {
    expect(stepTarget(1, 'next', 3)).toBe(2)
    expect(stepTarget(1, 'previous', 3)).toBe(0)
  })

  it('goes nowhere past the last story', () => {
    expect(stepTarget(2, 'next', 3)).toBeNull()
  })

  it('returns the first story for previous on it, which restarts it', () => {
    expect(stepTarget(0, 'previous', 3)).toBe(0)
  })
})

describe('the feed', () => {
  const width = 390

  it('plays the story more than half in view', () => {
    expect(indexAt(0, width, 5)).toBe(0)
    expect(indexAt(width * 0.49, width, 5)).toBe(0)
    expect(indexAt(width * 0.51, width, 5)).toBe(1)
    expect(indexAt(width * 2.6, width, 5)).toBe(3)
  })

  it('stays inside the stories when the scroller overshoots in its rubber band', () => {
    expect(indexAt(-80, width, 5)).toBe(0)
    expect(indexAt(width * 4 + 80, width, 5)).toBe(4)
  })

  it('has landed only when one panel fills the scrollport, rounding noise allowed', () => {
    expect(isAligned(width * 3, width)).toBe(true)
    expect(isAligned(width * 3 - 0.4, width)).toBe(true)
    expect(isAligned(width * 3 - 12, width)).toBe(false)
  })

  it('sees one panel at rest and two mid-turn', () => {
    expect(panelsInView(width * 2, width, 5)).toEqual([2])
    expect(panelsInView(width * 2 - 0.3, width, 5)).toEqual([2])
    expect(panelsInView(width * 2.3, width, 5)).toEqual([2, 3])
    expect(panelsInView(-30, width, 5)).toEqual([0])
  })

  it('scrolls to the start edge of a story', () => {
    expect(offsetOf(0, width)).toBe(0)
    expect(offsetOf(4, width)).toBe(width * 4)
    expect(indexAt(offsetOf(4, width), width, 5)).toBe(4)
  })

  it('copes with a scroller that has no width yet', () => {
    expect(indexAt(120, 0, 5)).toBe(0)
    expect(isAligned(120, 0)).toBe(true)
    expect(panelsInView(120, 0, 5)).toEqual([0])
  })
})

describe('isVisitHeld', () => {
  const here: Position = { index: 1, epoch: 3 }
  // What the player stores when a control inside the story is activated.
  const hold = here.epoch

  it('holds the visit in which a story control was activated', () => {
    expect(isVisitHeld(hold, here)).toBe(true)
    expect(isVisitHeld(null, here)).toBe(false)
  })

  it('releases on a move to another story', () => {
    expect(isVisitHeld(hold, visit(here, 2))).toBe(false)
    expect(isVisitHeld(hold, visit(here, 0))).toBe(false)
  })

  it('runs again on a new visit to the same story, and on a restart', () => {
    const back = visit(visit(here, 2), 1)
    expect(back.index).toBe(here.index)
    expect(isVisitHeld(hold, back)).toBe(false)
    expect(isVisitHeld(hold, visit(here, here.index))).toBe(false)
  })
})

describe('mountedIndices', () => {
  it('keeps the current story and its neighbours', () => {
    expect(mountedIndices(3, 10)).toEqual([2, 3, 4])
  })

  it('clips at both ends', () => {
    expect(mountedIndices(0, 10)).toEqual([0, 1])
    expect(mountedIndices(9, 10)).toEqual([8, 9])
    expect(mountedIndices(0, 1)).toEqual([0])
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
