import { describe, expect, it } from 'vitest'
import { clearRange, KEEP_OUT_MARGIN, liveryBlockers, liveryGeometry, type Blocker, type LiveryPattern } from './livery-paths'

// A 9:16 frame where 1cqi is 10px.
const W = 1000
const H = 1778
const zone = (pattern: LiveryPattern, sets = 1) => liveryBlockers(liveryGeometry(pattern, W, H, sets), KEEP_OUT_MARGIN * 10)
const row = (top: number, bottom: number) => ({ top: (top * H) / 100, bottom: (bottom * H) / 100, left: 60, right: 940 })

describe('clearRange', () => {
  const disc: Blocker = { x: 800, y: 100, r: 50 }

  it('leaves a box alone when no band reaches its rows', () => {
    expect(clearRange([disc], { top: 200, bottom: 260, left: 60, right: 940 })).toEqual({ left: 60, right: 940 })
  })

  it('pulls the end edge in for a band on the end side', () => {
    expect(clearRange([disc], { top: 80, bottom: 120, left: 60, right: 940 })).toEqual({ left: 60, right: 750 })
  })

  it('pushes the start edge out for a band on the start side', () => {
    expect(clearRange([{ x: 150, y: 100, r: 50 }], { top: 80, bottom: 120, left: 60, right: 940 })).toEqual({ left: 200, right: 940 })
  })

  it('takes only the part of a disc that reaches into the rows', () => {
    // The box starts 30px under the disc's centre: the chord there is 40px either side.
    expect(clearRange([disc], { top: 130, bottom: 190, left: 60, right: 940 }).right).toBe(760)
  })

  it('never returns an inverted range', () => {
    const range = clearRange([{ x: 520, y: 100, r: 600 }], { top: 80, bottom: 120, left: 60, right: 940 })
    expect(range.right).toBeGreaterThanOrEqual(range.left)
  })
})

describe('livery keep-out', () => {
  it('leaves the whole width free above every pattern that lives at the foot of the frame', () => {
    for (const pattern of ['sweep', 'speed', 'chevron'] as const) {
      expect(clearRange(zone(pattern, 2), row(12, 68))).toEqual({ left: 60, right: 940 })
    }
  })

  it('keeps text beside the arc out of its bulge, and frees it again below y 54%', () => {
    const beside = clearRange(zone('arc'), row(30, 40))
    expect(beside.left).toBe(60)
    expect(beside.right).toBeLessThan(880)
    expect(beside.right).toBeGreaterThan(820)
    expect(clearRange(zone('arc'), row(54, 60))).toEqual({ left: 60, right: 940 })
  })

  it('ends every line short of the rail', () => {
    const range = clearRange(zone('rail'), row(20, 24))
    expect(range.right).toBeLessThan(900)
    expect(range.right).toBeGreaterThan(860)
  })

  it('narrows text from both sides as it goes down into the chevron', () => {
    const high = clearRange(zone('chevron', 2), row(81, 83))
    const low = clearRange(zone('chevron', 2), row(90, 92))
    expect(high.right - high.left).toBeGreaterThan(700)
    expect(low.right - low.left).toBeLessThan(high.right - high.left)
    // Symmetric about the centre line.
    expect(low.left - 60).toBeCloseTo(940 - low.right, 0)
  })

  it('frees the end of a row once the sweep has passed under it', () => {
    // At y 89% the bands cross near the start edge and the end of the row is clear ground.
    const range = clearRange(zone('sweep'), row(89, 92))
    expect(range.right).toBe(940)
    expect(range.left).toBeGreaterThan(300)
  })
})
