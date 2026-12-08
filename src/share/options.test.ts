import { describe, expect, it } from 'vitest'
import { DEFAULT_POSTER_OPTIONS, defaultPosterOptions } from './options'

describe('defaultPosterOptions', () => {
  it('hides nothing on a story without privacy flags', () => {
    expect(defaultPosterOptions({})).toEqual({ hideAmounts: false, hideDescriptions: false, hideNames: false })
    expect(defaultPosterOptions({})).toEqual(DEFAULT_POSTER_OPTIONS)
  })

  it('hides amounts until the user asks for them on a story with private amounts', () => {
    expect(defaultPosterOptions({ privateAmounts: true })).toEqual({ hideAmounts: true, hideDescriptions: false, hideNames: false })
  })

  it('hides names until the user asks for them on a story about people', () => {
    expect(defaultPosterOptions({ hidesNames: true })).toEqual({ hideAmounts: false, hideDescriptions: false, hideNames: true })
  })

  it('applies both when a story sets both', () => {
    expect(defaultPosterOptions({ privateAmounts: true, hidesNames: true })).toMatchObject({ hideAmounts: true, hideNames: true })
  })

  it('treats an explicit false like an absent flag', () => {
    expect(defaultPosterOptions({ privateAmounts: false, hidesNames: false })).toEqual(DEFAULT_POSTER_OPTIONS)
  })
})
