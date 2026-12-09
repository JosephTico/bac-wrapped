import { describe, expect, it } from 'vitest'
import { sampleWrapped } from '../../../sample/wrapped'
import { STILL_THEMES, STILLS_FINGERPRINT } from './fingerprint'
import { STILL_STORIES, stillsFingerprint } from './print'

describe("the opening's stills", () => {
  it('are photographs of the sample year as it is now', () => {
    expect(
      stillsFingerprint(sampleWrapped),
      'The sample year changed under the stills of the opening. Take them again: `node scripts/opening-stills.mjs` (with the dev server running).',
    ).toBe(STILLS_FINGERPRINT)
  })

  it('has one for every board of the hand', () => {
    expect(Object.keys(STILL_THEMES).sort(), 'Take the stills again: `node scripts/opening-stills.mjs`.').toEqual([...STILL_STORIES].sort())
  })
})

describe('stillsFingerprint', () => {
  it('changes with what the five stories show, and with nothing else', () => {
    const before = stillsFingerprint(sampleWrapped)
    expect(stillsFingerprint({ ...sampleWrapped, year: sampleWrapped.year + 1 })).not.toBe(before)
    expect(stillsFingerprint({ ...sampleWrapped, quiz: null, cards: null })).toBe(before)
  })
})
