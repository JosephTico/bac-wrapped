import { describe, expect, it } from 'vitest'
import { formatColones, formatMoney } from '../format'
import { maskAmount } from './mask'

describe('maskAmount', () => {
  it('returns the amount untouched while amounts are shown', () => {
    expect(maskAmount(formatColones(1_250_000), false)).toBe(formatColones(1_250_000))
  })

  it('hides every digit of a colones amount', () => {
    const masked = maskAmount(formatColones(1_250_000), true)
    expect(masked).toBe('₡ •••')
    expect(masked).not.toMatch(/\d/)
  })

  it('keeps the dollar sign for a dollar amount', () => {
    const masked = maskAmount(formatMoney(1234.56, 'USD'), true)
    expect(masked).toBe('$ •••')
    expect(masked).not.toMatch(/\d/)
  })

  it('masks amounts of any size to the same text, so their length reveals nothing', () => {
    expect(maskAmount(formatColones(5), true)).toBe(maskAmount(formatColones(98_765_432), true))
  })
})
