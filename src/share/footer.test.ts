import { describe, expect, it } from 'vitest'
import { fitFooter, type FooterOptions, type MeasureFooter } from './footer'

// A stand-in for the mono face: every character is 0.6em wide.
const measure: MeasureFooter = (text, size) => text.length * size * 0.6
const base: FooterOptions = { host: 'bacwrapped.josvar.com', width: 950, size: 37 }

describe('fitFooter', () => {
  it('sets the host at the preferred size when it fits', () => {
    expect(fitFooter(measure, base)).toBe(37)
  })

  it('sets a host too long for the band at the largest size that holds all of it', () => {
    // 64 characters: 1 421px at the preferred size.
    const host = `${'a'.repeat(60)}.com`
    const size = fitFooter(measure, { ...base, host })
    expect(measure(host, size)).toBeLessThanOrEqual(950)
    expect(measure(host, size + 1)).toBeGreaterThan(950)
  })

  it('never leaves the host wider than the band, whatever its length', () => {
    for (let length = 4; length <= 400; length += 7) {
      const host = `${'a'.repeat(length)}.com`
      expect(measure(host, fitFooter(measure, { ...base, host })), `host of ${length + 4} characters`).toBeLessThanOrEqual(950)
    }
  })
})
