import { describe, expect, it } from 'vitest'
import { stageLength, stagePlace, STAGE_MS } from './opening'

describe('stageLength', () => {
  it('is the whole stage when the code is there with the first paint', () => {
    expect(stageLength(120, 120)).toBe(STAGE_MS)
    // A clock that reads before the paint entry is no reason to stay longer.
    expect(stageLength(300, 250)).toBe(STAGE_MS)
  })

  it('gives back the time a late start took, up to a limit', () => {
    expect(stageLength(100, 500)).toBe(STAGE_MS - 400)
    expect(stageLength(100, 5000)).toBe(STAGE_MS - 700)
  })
})

describe('stagePlace', () => {
  it('centres the wordmark across the screen and a third of the way down', () => {
    const mark = { x: 20, y: 40, width: 220, height: 96 }
    const place = stagePlace(mark, { width: 390, height: 664 })
    expect(mark.x + mark.width / 2 + place.x).toBe(195)
    expect(mark.y + mark.height / 2 + place.y).toBeCloseTo(664 * 0.34)
  })

  it('grows it to the width a phone has, and stops at the height a wide screen allows', () => {
    const phone = stagePlace({ x: 20, y: 40, width: 220, height: 96 }, { width: 390, height: 664 })
    expect(220 * phone.scale).toBeCloseTo(390 - 2 * 390 * 0.06)
    const wide = stagePlace({ x: 120, y: 64, width: 544, height: 188 }, { width: 1280, height: 800 })
    expect(188 * wide.scale).toBeCloseTo(800 * 0.3)
  })

  it('never sets it smaller than it is in the header', () => {
    expect(stagePlace({ x: 20, y: 40, width: 350, height: 300 }, { width: 390, height: 500 }).scale).toBe(1)
  })
})
