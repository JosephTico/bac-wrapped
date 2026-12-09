import { describe, expect, it } from 'vitest'
import { AREA, BOARDS_MAX, GAPS, stackLayout, type StackBlock } from './layout'

/** A frame's units in px: a tall phone, a small 9:16 phone and the poster. */
const FRAMES = { tall: { cqi: 3.9, cqb: 8.44 }, small: { cqi: 3.2, cqb: 5.68 }, poster: { cqi: 10.8, cqb: 19.2 } }
const ORDER: StackBlock[] = ['figure', 'words', 'estimate', 'line', 'closing']

/** Heights in cqi: every sentence on two lines, or on one. */
const TWO_LINES = { figure: 13.6, words: 8.2, estimate: 8.4, line: 10.6, closing: 12 }
const ONE_LINE = { figure: 13.6, words: 8.2, estimate: 4.2, line: 5.3, closing: 7.5 }

function px(heights: Record<StackBlock, number>, cqi: number): Record<StackBlock, number> {
  return Object.fromEntries(ORDER.map((block) => [block, heights[block] * cqi])) as Record<StackBlock, number>
}

describe.each(Object.entries(FRAMES))('the deductions stack on a %s frame', (_, { cqi, cqb }) => {
  it.each([
    ['two lines', TWO_LINES],
    ['one line', ONE_LINE],
  ])('keeps its gap above every block with sentences on %s', (__, cqiHeights) => {
    const heights = px(cqiHeights, cqi)
    const at = stackLayout(heights, cqi, cqb)
    ORDER.slice(1).forEach((block, index) => {
      const above = ORDER[index]
      expect(at[block] - (at[above] + heights[above])).toBeCloseTo(GAPS[block] * cqi, 6)
    })
    expect(at.figure - (at.boards.y + at.boards.height)).toBeCloseTo(GAPS.figure * cqi, 6)
  })

  it('stands on the same line whatever its height, clear of the share bar', () => {
    for (const cqiHeights of [TWO_LINES, ONE_LINE]) {
      const heights = px(cqiHeights, cqi)
      expect(stackLayout(heights, cqi, cqb).closing + heights.closing).toBeCloseTo(AREA.bottom * cqb, 6)
    }
  })

  it('gives the boards what the stack leaves, never past their cap or the top of the area', () => {
    const short = stackLayout(px(ONE_LINE, cqi), cqi, cqb).boards
    const long = stackLayout(px(TWO_LINES, cqi), cqi, cqb).boards
    for (const boards of [short, long]) {
      expect(boards.height).toBeLessThanOrEqual(BOARDS_MAX * cqb + 1e-6)
      expect(boards.y).toBeGreaterThanOrEqual(AREA.top * cqb - 1e-6)
      expect(boards.height).toBeGreaterThan(0)
    }
    expect(long.height).toBeLessThanOrEqual(short.height)
  })
})

describe('the rhythm of the stack', () => {
  it('ties the estimate to the figure, sets the line apart and closes in between', () => {
    expect(GAPS.words).toBeLessThan(GAPS.estimate)
    expect(GAPS.estimate).toBeLessThan(GAPS.closing)
    expect(GAPS.closing).toBeLessThan(GAPS.line)
  })

  it('never gives the boards a negative height when the stack is taller than the frame', () => {
    const { cqi, cqb } = FRAMES.small
    const huge = px({ figure: 60, words: 30, estimate: 30, line: 30, closing: 30 }, cqi)
    expect(stackLayout(huge, cqi, cqb).boards.height).toBe(0)
  })
})
