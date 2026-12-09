import { describe, expect, it } from 'vitest'
import { tabularRuns } from './tabular'

/** A proportional face: a 1 is narrow, an 8 is wide, every other character is 6. */
const measure = (run: string) => Array.from(run, (char) => (char === '1' ? 3 : char === '8' ? 9 : 6)).reduce((sum, width) => sum + width, 0)

describe('a line on tabular figures', () => {
  it('gives amounts with the same number of digits the same width', () => {
    expect(tabularRuns('₡11 111', measure, 7).width).toBe(tabularRuns('₡88 888', measure, 7).width)
    expect(tabularRuns('₡11 111', measure, 7).width).toBe(6 + 2 * 7 + 6 + 3 * 7)
  })

  it('places each digit in its own cell and keeps the other characters together', () => {
    expect(tabularRuns('N.º 18%', measure, 7).runs).toEqual([
      { text: 'N.º ', x: 0, width: 24 },
      { text: '1', x: 24, width: 7 },
      { text: '8', x: 31, width: 7 },
      { text: '%', x: 38, width: 6 },
    ])
  })

  it('leaves a line without digits as one measured run', () => {
    expect(tabularRuns('el más tranquilo', measure, 7)).toEqual({ runs: [{ text: 'el más tranquilo', x: 0, width: 96 }], width: 96 })
    expect(tabularRuns('', measure, 7)).toEqual({ runs: [], width: 0 })
  })
})
