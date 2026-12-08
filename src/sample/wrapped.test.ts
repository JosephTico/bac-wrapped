import { describe, expect, it } from 'vitest'
import { cleanTeaser } from '../insights/digest'
import { sampleWrapped } from './wrapped'

describe('sample narrative', () => {
  const narrative = sampleWrapped.narrative!

  it('has teasers that pass the same rule as the AI’s, unchanged', () => {
    for (const [story, text] of Object.entries(narrative.teasers)) {
      expect(cleanTeaser(story, text!), story).toBe(text)
    }
  })

  it('has no quiz teaser: the quiz shows its own question', () => {
    expect(narrative.teasers).not.toHaveProperty('quiz')
  })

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
