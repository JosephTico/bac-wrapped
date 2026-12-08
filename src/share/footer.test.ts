import { describe, expect, it } from 'vitest'
import { fitFooter, type FooterOptions, type MeasureFooter } from './footer'

// Stand-in fonts: the credit's letters are 0.55em wide, the mono host's 0.6em.
const measure: MeasureFooter = (text, size, side) => text.length * size * (side === 'host' ? 0.6 : 0.55)
const base: FooterOptions = { year: 2026, host: 'wrapped.josvar.com', width: 950, gap: 32, size: 37, floor: 26 }
/** The fit, and the inline room it takes on one line. */
function row(options: FooterOptions) {
  const fit = fitFooter(measure, options)
  return { ...fit, used: measure(fit.credit, fit.size, 'credit') + options.gap + measure(fit.host, fit.size, 'host') }
}

describe('fitFooter', () => {
  it('keeps the full credit at full size when both fit', () => {
    expect(fitFooter(measure, { ...base, width: 1100 })).toEqual({ credit: 'BAC Wrapped 2026 · no oficial', host: 'wrapped.josvar.com', size: 37, stacked: false })
  })

  it('shrinks both sides before giving anything up', () => {
    const fit = row({ ...base, host: 'bacwrapped.josvar.com' })
    expect(fit.credit).toBe('BAC Wrapped 2026 · no oficial')
    expect(fit.stacked).toBe(false)
    expect(fit.size).toBeLessThan(37)
    expect(fit.size).toBeGreaterThanOrEqual(26)
    expect(fit.used).toBeLessThanOrEqual(950)
  })

  it('drops the year once the floor is not enough, and goes back to the largest size that fits', () => {
    // 34 characters: too long beside the full credit even at the floor.
    const fit = row({ ...base, host: `${'a'.repeat(30)}.com` })
    expect(fit.credit).toBe('BAC Wrapped · no oficial')
    expect(fit.stacked).toBe(false)
    expect(fit.used).toBeLessThanOrEqual(950)
    // Without the year there is room above the floor again.
    expect(fit.size).toBeGreaterThan(26)
  })

  it('stacks the host under the credit when one line cannot hold both', () => {
    // 50 characters: no size above the floor holds it beside even the short credit.
    const fit = fitFooter(measure, { ...base, host: `${'a'.repeat(46)}.com` })
    expect(fit.stacked).toBe(true)
    expect(fit.credit).toBe('BAC Wrapped · no oficial')
    expect(measure(fit.host, fit.size, 'host')).toBeLessThanOrEqual(950)
  })

  it('never overlaps on one line, for hosts of any length', () => {
    for (let length = 4; length <= 90; length += 3) {
      const fit = row({ ...base, host: `${'a'.repeat(length)}.com` })
      if (!fit.stacked) expect(fit.used, `host of ${length + 4} characters`).toBeLessThanOrEqual(950)
    }
  })

  it('always says the poster is unofficial', () => {
    for (const host of ['a.co', 'bacwrapped.josvar.com', 'x'.repeat(120)]) {
      expect(fitFooter(measure, { ...base, host }).credit).toContain('no oficial')
    }
  })
})
