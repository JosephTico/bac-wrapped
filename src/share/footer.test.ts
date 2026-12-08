import { describe, expect, it } from 'vitest'
import { fitFooter, type FooterOptions, type MeasureFooter } from './footer'

// Stand-in fonts: the credit's letters are 0.55em wide, the mono host's 0.6em.
const measure: MeasureFooter = (text, size, side) => text.length * size * (side === 'host' ? 0.6 : 0.55)
const base: FooterOptions = { year: 2026, host: 'bacwrapped.josvar.com', width: 950, gap: 32, size: 37, floor: 26 }
/** The fit, and the inline room it takes on one line. */
function row(options: FooterOptions) {
  const fit = fitFooter(measure, options)
  return { ...fit, used: measure(fit.credit, fit.size, 'credit') + options.gap + measure(fit.host, fit.size, 'host') }
}

describe('fitFooter', () => {
  it('keeps the credit with its year at full size when both fit', () => {
    expect(fitFooter(measure, base)).toEqual({ credit: 'BAC Wrapped 2026', host: 'bacwrapped.josvar.com', size: 37, stacked: false })
  })

  it('shrinks both sides before giving anything up', () => {
    // 36 characters: too long beside the credit at full size, fine a few sizes down.
    const fit = row({ ...base, host: `${'a'.repeat(32)}.com` })
    expect(fit.credit).toBe('BAC Wrapped 2026')
    expect(fit.stacked).toBe(false)
    expect(fit.size).toBeLessThan(37)
    expect(fit.size).toBeGreaterThanOrEqual(26)
    expect(fit.used).toBeLessThanOrEqual(950)
  })

  it('drops the year once the floor is not enough, and goes back to the largest size that fits', () => {
    // 46 characters: too long beside the dated credit even at the floor.
    const fit = row({ ...base, host: `${'a'.repeat(42)}.com` })
    expect(fit.credit).toBe('BAC Wrapped')
    expect(fit.stacked).toBe(false)
    expect(fit.used).toBeLessThanOrEqual(950)
    // Without the year there is room above the floor again.
    expect(fit.size).toBeGreaterThan(26)
  })

  it('stacks the host under the credit when one line cannot hold both', () => {
    // 56 characters: no size holds it beside even the short credit.
    const fit = fitFooter(measure, { ...base, host: `${'a'.repeat(52)}.com` })
    expect(fit.stacked).toBe(true)
    expect(fit.credit).toBe('BAC Wrapped')
    expect(measure(fit.host, fit.size, 'host')).toBeLessThanOrEqual(950)
  })

  it('never overlaps on one line, for hosts of any length', () => {
    for (let length = 4; length <= 90; length += 3) {
      const fit = row({ ...base, host: `${'a'.repeat(length)}.com` })
      if (!fit.stacked) expect(fit.used, `host of ${length + 4} characters`).toBeLessThanOrEqual(950)
    }
  })
})
