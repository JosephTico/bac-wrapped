import { describe, expect, it } from 'vitest'
import { listBanks, readForcedBanks, wordmarkFor } from './bank-mark'

const from = (...banks: Parameters<typeof wordmarkFor>[0]) => banks.map((bank) => ({ bank }))

describe('listBanks', () => {
  it('puts BAC first and keeps the others in the order their first statement was added', () => {
    expect(listBanks(from('promerica', 'bcr', 'promerica', 'bac', 'bcr'))).toEqual(['bac', 'promerica', 'bcr'])
    expect(listBanks(from('davivienda', 'bcr'))).toEqual(['davivienda', 'bcr'])
    expect(listBanks([])).toEqual([])
  })
})

describe('wordmarkFor', () => {
  it('is the product name with no statement or with BAC alone', () => {
    expect(wordmarkFor([])).toEqual({ lines: ['BAC', 'WRAPPED'], struck: false })
    expect(wordmarkFor(['bac'])).toEqual({ lines: ['BAC', 'WRAPPED'], struck: false })
  })

  it('crosses BAC out and puts the other bank beside it, as one piece that cannot wrap', () => {
    expect(wordmarkFor(['bcr'])).toEqual({ lines: ['BAC\u00a0\u200aBCR', 'WRAPPED'], struck: true })
    expect(wordmarkFor(['bn'])).toEqual({ lines: ['BAC\u00a0\u200aBN', 'WRAPPED'], struck: true })
  })

  it('joins several other banks with plus signs that stay with the name after them', () => {
    expect(wordmarkFor(['bcr', 'promerica'])).toEqual({ lines: ['BAC\u00a0\u200aBCR +\u00a0PROMERICA', 'WRAPPED'], struck: true })
  })

  it('keeps BAC and adds the others after a plus, the first one on its line', () => {
    expect(wordmarkFor(['bac', 'davivienda', 'bcr'])).toEqual({ lines: ['BAC\u00a0+\u00a0DAVIVIENDA +\u00a0BCR', 'WRAPPED'], struck: false })
  })

  it('keeps a two-letter mark on the line of the name before it', () => {
    expect(wordmarkFor(['bac', 'davivienda', 'bn']).lines[0]).toBe('BAC\u00a0+\u00a0DAVIVIENDA\u00a0+\u00a0BN')
    expect(wordmarkFor(['bcr', 'bn', 'promerica']).lines[0]).toBe('BAC\u00a0\u200aBCR\u00a0+\u00a0BN +\u00a0PROMERICA')
  })
})

describe('readForcedBanks', () => {
  it('reads known ids, drops unknown ones, and is null without the parameter', () => {
    expect(readForcedBanks('?banks=bcr,nope,bac')).toEqual(['bac', 'bcr'])
    expect(readForcedBanks('?banks=')).toEqual([])
    expect(readForcedBanks('?demo=sample')).toBeNull()
  })
})
