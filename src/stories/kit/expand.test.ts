import { describe, expect, it } from 'vitest'
import { EXPAND_WINDOW, expandCount, moreEdges, nodeClip, WHEEL_NUDGE, wheelIntent } from './expand-rules'

describe('the opener of an expanding story', () => {
  it('announces how many there are, and a hundred at most', () => {
    expect(expandCount(43, 5)).toBe(43)
    expect(expandCount(100, 5)).toBe(100)
    expect(expandCount(312, 5)).toBe(100)
  })

  it('is not there when the story already shows them all', () => {
    expect(expandCount(5, 5)).toBeNull()
    expect(expandCount(3, 5)).toBeNull()
    expect(expandCount(0, 5)).toBeNull()
  })
})

describe('the wheel on an expanding story', () => {
  it('opens from the story and folds from the top of the sheet', () => {
    expect(wheelIntent(WHEEL_NUDGE, 'story')).toBe('sheet')
    expect(wheelIntent(-WHEEL_NUDGE, 'top')).toBe('story')
  })

  it('ignores a nudge, and a turn the wrong way', () => {
    expect(wheelIntent(WHEEL_NUDGE - 1, 'story')).toBeNull()
    expect(wheelIntent(-200, 'story')).toBeNull()
    expect(wheelIntent(200, 'top')).toBeNull()
  })

  it('only scrolls inside the sheet', () => {
    expect(wheelIntent(-200, 'inside')).toBeNull()
    expect(wheelIntent(200, 'inside')).toBeNull()
  })
})

describe('the cue that a window has more rows', () => {
  it('marks the edges with rows beyond them', () => {
    expect(moreEdges(0, 300, 900)).toEqual({ above: false, below: true })
    expect(moreEdges(250, 300, 900)).toEqual({ above: true, below: true })
    expect(moreEdges(600, 300, 900)).toEqual({ above: true, below: false })
  })

  it('marks none when everything fits', () => {
    expect(moreEdges(0, 300, 300)).toEqual({ above: false, below: false })
    expect(moreEdges(0, 300, 301.4)).toEqual({ above: false, below: false })
  })
})

describe('where an open node grows from', () => {
  const panel = { top: 100, bottom: 600, left: 20, right: 370 }

  it('starts at the node inside its panel, on every side', () => {
    expect(nodeClip({ top: 300, bottom: 340, left: 20, right: 370 }, panel)).toEqual({ top: 200, bottom: 260, left: 0, right: 0 })
    expect(nodeClip({ top: 300, bottom: 340, left: 60, right: 250 }, panel)).toEqual({ top: 200, bottom: 260, left: 40, right: 120 })
  })

  it('starts at the nearest edge for a node outside the panel, never past it', () => {
    expect(nodeClip({ top: 40, bottom: 80, left: 20, right: 370 }, panel)).toEqual({ top: 0, bottom: 500, left: 0, right: 0 })
    expect(nodeClip({ top: 700, bottom: 740, left: 20, right: 370 }, panel)).toEqual({ top: 500, bottom: 0, left: 0, right: 0 })
    expect(nodeClip({ top: 300, bottom: 340, left: 0, right: 400 }, panel)).toEqual({ top: 200, bottom: 260, left: 0, right: 0 })
  })
})

describe('the window of an expansion', () => {
  it('stays under the top band and above the share bar', () => {
    expect(EXPAND_WINDOW.top).toBeGreaterThanOrEqual(11)
    expect(EXPAND_WINDOW.bottom).toBeLessThanOrEqual(86)
  })
})
