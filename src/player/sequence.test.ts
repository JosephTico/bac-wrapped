import { describe, expect, it } from 'vitest'
import { sampleWrapped } from '../sample/wrapped'
import type { StoryDefinition } from '../stories/types'
import {
  followStop,
  indexAt,
  inView,
  isAligned,
  isQuickMove,
  QUICK_MOVE_MS,
  isStopped,
  isVisitHeld,
  mountedIndices,
  NO_STOP,
  OFFER_NEXT_AFTER_MS,
  offersNext,
  offsetOf,
  landOn,
  playableStories,
  resolveThemes,
  stepTarget,
  storyDuration,
  tapMove,
  visit,
  type Position,
  type StopConditions,
  type Stop,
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

  it('lands on the story more than half in view', () => {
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

  it('says which two stories show and how much of the second, for the ink of the chrome', () => {
    expect(inView(width * 2, width, 5)).toEqual({ from: 2, to: 3, share: 0 })
    expect(inView(width * 2.25, width, 5)).toEqual({ from: 2, to: 3, share: 0.25 })
    // The rubber band past either end shows one story only.
    expect(inView(-80, width, 5)).toEqual({ from: 0, to: 1, share: 0 })
    expect(inView(width * 4 + 80, width, 5)).toEqual({ from: 4, to: 4, share: 0 })
  })

  it('takes a move for browsing when it starts mid-turn or soon after the last one, never a first or an unhurried one', () => {
    expect(isQuickMove(null, 5000, false)).toBe(false)
    expect(isQuickMove(1000, 1000 + QUICK_MOVE_MS - 1, false)).toBe(true)
    expect(isQuickMove(1000, 1000 + QUICK_MOVE_MS, false)).toBe(false)
    expect(isQuickMove(null, 5000, true)).toBe(true)
  })

  /**
   * Plays a turn as the player sees it: one scroll offset per frame (in stories), landing only
   * where the offset is aligned. Returns the visit after each frame and which panels were
   * active, so "active" here is what the slot tells a story.
   */
  function turn(start: Position, frames: number[]) {
    let position = start
    const states = frames.map((at) => {
      if (isAligned(at * width, width)) position = landOn(position, indexAt(at * width, width, 5))
      return { at, active: position.index, epoch: position.epoch }
    })
    return { position, states }
  }
  it('turn and settle: the story left stays active until the feed lands on the next, then is rewound', () => {
    const start: Position = { index: 1, epoch: 4 }
    const { position, states } = turn(start, [1, 1.2, 1.6, 1.9, 2])
    // Past the halfway mark nothing changes yet: the panel turning in stays at its start.
    expect(states.slice(0, 4).map((s) => [s.active, s.epoch])).toEqual([
      [1, 4],
      [1, 4],
      [1, 4],
      [1, 4],
    ])
    expect(position).toEqual({ index: 2, epoch: 5 })
  })

  it('turn and come back: the same visit goes on, with nothing restarted', () => {
    const start: Position = { index: 1, epoch: 4 }
    const { position, states } = turn(start, [1, 1.3, 1.7, 1.55, 1.2, 1])
    expect(position).toBe(start)
    expect(states.every((s) => s.active === 1 && s.epoch === 4)).toBe(true)
    // The neighbour that was peeked at was never the active one, so it never played.
    expect(states.some((s) => s.active === 2)).toBe(false)
  })

  it('three quick turns: one visit, to where the feed lands, and none on the way', () => {
    const start: Position = { index: 0, epoch: 0 }
    const { position, states } = turn(start, [0, 0.6, 1.4, 2.2, 2.7, 3])
    expect(states.slice(0, 5).every((s) => s.active === 0 && s.epoch === 0)).toBe(true)
    expect(position).toEqual({ index: 3, epoch: 1 })
  })

  it('three quick turns that end where they began are no visit at all', () => {
    const start: Position = { index: 2, epoch: 7 }
    expect(turn(start, [2, 2.7, 3.3, 2.6, 1.8, 2.4, 2]).position).toBe(start)
  })

  it('scrolls to the start edge of a story', () => {
    expect(offsetOf(0, width)).toBe(0)
    expect(offsetOf(4, width)).toBe(width * 4)
    expect(indexAt(offsetOf(4, width), width, 5)).toBe(4)
  })

  it('copes with a scroller that has no width yet', () => {
    expect(indexAt(120, 0, 5)).toBe(0)
    expect(isAligned(120, 0)).toBe(true)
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

  it('takes taps all the way down on a story without a share bar, where the cover\'s label sits', () => {
    expect(tapMove(140, 730, 300, 800, false)).toBe('next')
    expect(tapMove(40, 730, 300, 800, false)).toBe('previous')
    expect(tapMove(140, 80, 300, 800, false)).toBeNull()
  })
})

describe('the next arrow asking for the tap', () => {
  const playing: StopConditions = { paused: false, visitHeld: false, waiting: false, pressing: false, sharing: false, turning: false, last: false }

  /** Drives the rule the way the player does: one call per change of conditions, on a fake clock. */
  function run(steps: [at: number, conditions: StopConditions, epoch?: number][]) {
    let stop: Stop = NO_STOP
    for (const [at, conditions, epoch = 0] of steps) stop = followStop(stop, isStopped(conditions), epoch, at)
    return (now: number) => offersNext(stop, now)
  }

  it('shows once a paused story has been stopped for five seconds, not before', () => {
    const shown = run([[1000, { ...playing, paused: true }]])
    expect(shown(1000 + OFFER_NEXT_AFTER_MS - 1)).toBe(false)
    expect(shown(1000 + OFFER_NEXT_AFTER_MS)).toBe(true)
  })

  it('counts a story held by its own controls, whether or not it also waits', () => {
    expect(run([[0, { ...playing, visitHeld: true }]])(OFFER_NEXT_AFTER_MS)).toBe(true)
    expect(run([[0, { ...playing, visitHeld: true, waiting: true }]])(OFFER_NEXT_AFTER_MS)).toBe(true)
  })

  it('never asks while the story waits for an answer the person owes, paused or not', () => {
    expect(run([[0, { ...playing, waiting: true }]])(60_000)).toBe(false)
    expect(run([[0, { ...playing, waiting: true, paused: true }]])(60_000)).toBe(false)
  })

  it('never shows for a story that is playing', () => {
    expect(run([[0, playing]])(60_000)).toBe(false)
  })

  it('does not count while a finger is still down, and starts over when it lifts', () => {
    const paused = { ...playing, paused: true }
    const shown = run([
      [0, paused],
      [3000, { ...paused, pressing: true }],
      [9000, paused],
    ])
    expect(shown(9000 + OFFER_NEXT_AFTER_MS - 1)).toBe(false)
    expect(shown(9000 + OFFER_NEXT_AFTER_MS)).toBe(true)
    // Held down for six seconds on a playing story: nothing at any point.
    expect(run([[0, { ...playing, pressing: true }]])(6000)).toBe(false)
  })

  it('does not count while the share sheet is open or the feed is turning', () => {
    const paused = { ...playing, paused: true }
    expect(run([[0, { ...paused, sharing: true }]])(60_000)).toBe(false)
    expect(run([[0, { ...paused, turning: true }]])(60_000)).toBe(false)
  })

  it('hides on a return to playing and counts five seconds again from the next stop', () => {
    const paused = { ...playing, paused: true }
    const shown = run([
      [0, paused],
      [7000, playing],
      [8000, paused],
    ])
    expect(shown(8000 + OFFER_NEXT_AFTER_MS - 1)).toBe(false)
    expect(shown(8000 + OFFER_NEXT_AFTER_MS)).toBe(true)
  })

  it('starts over on a new visit, even when the story is stopped on both', () => {
    const held = { ...playing, visitHeld: true }
    const shown = run([
      [0, held, 3],
      [4000, held, 4],
    ])
    expect(shown(OFFER_NEXT_AFTER_MS)).toBe(false)
    expect(shown(4000 + OFFER_NEXT_AFTER_MS)).toBe(true)
  })

  it('never shows on the last story', () => {
    expect(run([[0, { ...playing, paused: true, last: true }]])(60_000)).toBe(false)
  })
})
