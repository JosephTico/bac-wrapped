import { describe, expect, it } from 'vitest'
import { formatColones, formatMoney } from '../format'
import { maskAmount, maskName } from './mask'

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

describe('maskName', () => {
  it('returns the name untouched while names are shown', () => {
    expect(maskName('Ana Mora', false)).toBe('Ana Mora')
  })

  it('replaces every letter with a dot and keeps the word lengths', () => {
    expect(maskName('Ana Mora', true)).toBe('••• ••••')
  })

  it('masks accented letters and ñ like any other letter', () => {
    expect(maskName('José Peña Solís', true)).toBe('•••• •••• •••••')
  })

  it('keeps punctuation and masks digits', () => {
    expect(maskName('M. Rojas-Vega (2)', true)).toBe('•. •••••-•••• (•)')
  })

  it('leaves no letter or digit of any script behind', () => {
    expect(maskName("O'Brien Ünal 李 42", true)).not.toMatch(/[\p{L}\p{N}]/u)
  })

  it('keeps an empty name empty', () => {
    expect(maskName('', true)).toBe('')
  })
})
