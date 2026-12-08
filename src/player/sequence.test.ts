import { describe, expect, it } from 'vitest'
import { sampleWrapped } from '../sample/wrapped'
import type { StoryDefinition } from '../stories/types'
import { mountedIndices, move, playableStories, tapMove } from './sequence'

function story(id: StoryDefinition['id'], available: boolean): StoryDefinition {
  return { id, duration: 5, theme: 'ticket', available: () => available, describe: () => id, Component: () => null }
}

describe('playableStories', () => {
  it('drops unavailable stories and keeps order', () => {
    const stories = [story('cover', true), story('movements', false), story('total-spent', true)]
    expect(playableStories(stories, sampleWrapped).map((s) => s.id)).toEqual(['cover', 'total-spent'])
  })
})

describe('move', () => {
  it('advances and bumps the epoch', () => {
    expect(move({ index: 0, epoch: 0 }, 'next', 3)).toEqual({ index: 1, epoch: 1 })
  })

  it('stays on the last story', () => {
    const last = { index: 2, epoch: 4 }
    expect(move(last, 'next', 3)).toBe(last)
  })

  it('goes back one story', () => {
    expect(move({ index: 2, epoch: 4 }, 'previous', 3)).toEqual({ index: 1, epoch: 5 })
  })

  it('restarts the first story on previous', () => {
    expect(move({ index: 0, epoch: 7 }, 'previous', 3)).toEqual({ index: 0, epoch: 8 })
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
  it('sends the left third back and the rest forward', () => {
    expect(tapMove(99, 300)).toBe('previous')
    expect(tapMove(100, 300)).toBe('next')
    expect(tapMove(299, 300)).toBe('next')
  })
})
