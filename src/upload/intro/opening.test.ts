import { describe, expect, it } from 'vitest'
import { openingPlan, stagePlace } from './opening'

describe('openingPlan', () => {
  it('runs through six names one after another, the first and the last a little longer, and brings BAC back', () => {
    const plan = openingPlan(6, 0)
    expect(plan.names.map((name) => name.for)).toEqual([200, 175, 175, 175, 175, 200])
    plan.names.slice(1).forEach((name, index) => expect(name.at).toBe(plan.names[index].at + plan.names[index].for))
    expect(plan.back).toBe(plan.names[5].at + 200)
    expect(plan.stage).toBeGreaterThanOrEqual((plan.back ?? 0) + 400)
  })

  it('never shows more names than the stage has time for', () => {
    expect(openingPlan(12, 0).names).toHaveLength(7)
  })

  it('does not count the usual gap between the first paint and the code as lateness', () => {
    expect(openingPlan(6, 200)).toEqual(openingPlan(6, 0))
  })

  it('pays lateness back with names before anything else', () => {
    const onTime = openingPlan(6, 0)
    const late = openingPlan(6, 600)
    expect(late.names.length).toBeLessThan(6)
    expect(late.names.length).toBeGreaterThan(0)
    // What is left of the run is whole: BAC stands as long as it does on time.
    expect(late.stage - (late.back ?? 0)).toBe(onTime.stage - (onTime.back ?? 0))
    expect(onTime.stage - late.stage).toBeGreaterThanOrEqual(300)
  })

  it('keeps every name it shows on screen long enough to be read', () => {
    for (const late of [0, 400, 700, 5000]) for (const name of openingPlan(6, late).names) expect(name.for).toBeGreaterThanOrEqual(160)
  })

  it('has no run without names, and still shortens a late stage', () => {
    const plain = openingPlan(0, 0)
    expect(plain.names).toEqual([])
    expect(plain.back).toBeNull()
    expect(openingPlan(0, 5000).stage).toBeLessThan(plain.stage)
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
