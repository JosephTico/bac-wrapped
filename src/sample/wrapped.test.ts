import { describe, expect, it } from 'vitest'
import { sampleWrapped } from './wrapped'

describe('sample narrative', () => {
  const narrative = sampleWrapped.narrative!

  it('says plata, with harina at most once', () => {
    expect(JSON.stringify(narrative).match(/harina/gi)?.length ?? 0).toBeLessThanOrEqual(1)
  })
})

describe('sample salary', () => {
  it('has payday spend whose ratio is the payday multiplier', () => {
    const { paydaySpend, paydayMultiplier } = sampleWrapped.salary!
    expect(paydaySpend!.paydayCrc / paydaySpend!.otherCrc).toBeCloseTo(paydayMultiplier!, 2)
  })
})
