import { describe, expect, it } from 'vitest'
import { maskName } from './mask'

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
