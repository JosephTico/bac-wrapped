import { describe, expect, it } from 'vitest'
import type { BankId } from '../domain/types'
import { listMarks, markLabel, markRows, readForcedMarks, wordmarkFor } from './bank-mark'

const from = (...banks: BankId[]) => banks.map((bank) => ({ bank }))

describe('markLabel', () => {
  it('drops what kind of institution it is, its legal form and the country', () => {
    expect(markLabel('Banco Lafise S.A.')).toBe('LAFISE')
    expect(markLabel('Scotiabank de Costa Rica, S.A.')).toBe('SCOTIABANK')
    expect(markLabel('Coopealianza R.L.')).toBe('COOPEALIANZA')
    expect(markLabel('Banco Nacional de Costa Rica')).toBe('NACIONAL')
  })

  it('cuts a long name at its first connector', () => {
    expect(markLabel('Banco Popular y de Desarrollo Comunal')).toBe('POPULAR')
    expect(markLabel('Mutual Cartago de Ahorro y Préstamo')).toBe('MUTUAL\u00a0CARTAGO')
  })

  it('keeps only the leading words that fit in fourteen characters, glued together', () => {
    expect(markLabel('Financiera Monge Crédito Fácil')).toBe('MONGE\u00a0CRÉDITO')
    expect(markLabel('Grupo Mutual Alajuela La Vivienda')).toBe('MUTUAL')
  })

  it('falls back to initials, and to a plain label when the name gives nothing', () => {
    expect(markLabel('Banco de Costa Rica')).toBe('BCR')
    expect(markLabel('')).toBe('OTRO')
    expect(markLabel('1234')).toBe('OTRO')
    expect(markLabel('Supercalifragilisticoespialidoso')).toBe('OTRO')
  })
})

describe('listMarks', () => {
  it('puts BAC first and keeps the others in the order their first statement was added', () => {
    expect(listMarks(from('promerica', 'bcr', 'promerica', 'bac', 'bcr'))).toEqual(['BAC', 'PROMERICA', 'BCR'])
    expect(listMarks(from('davivienda', 'bn'))).toEqual(['DAVIVIENDA', 'BN'])
    expect(listMarks([])).toEqual([])
  })

  it('labels an unknown bank from its printed name, once per label', () => {
    expect(
      listMarks([
        { bank: 'other', bankName: 'Banco Popular y de Desarrollo Comunal' },
        { bank: 'bac' },
        { bank: 'other', bankName: 'BANCO POPULAR' },
        { bank: 'other' },
      ]),
    ).toEqual(['BAC', 'POPULAR', 'OTRO'])
  })
})

describe('wordmarkFor', () => {
  it('is the product name with no statement or with BAC alone', () => {
    expect(wordmarkFor([])).toEqual({ lines: ['BAC', 'WRAPPED'], struck: false })
    expect(wordmarkFor(['BAC'])).toEqual({ lines: ['BAC', 'WRAPPED'], struck: false })
    expect(markRows(['BAC'])).toBe(0)
  })

  it('crosses BAC out and puts the other bank beside it, as one piece that cannot wrap', () => {
    expect(wordmarkFor(['BCR'])).toEqual({ lines: ['BAC\u00a0\u200aBCR', 'WRAPPED'], struck: true })
    expect(wordmarkFor(['BN'])).toEqual({ lines: ['BAC\u00a0\u200aBN', 'WRAPPED'], struck: true })
  })

  it('joins several other banks with plus signs that stay with the name after them', () => {
    expect(wordmarkFor(['BCR', 'PROMERICA'])).toEqual({ lines: ['BAC\u00a0\u200aBCR +\u00a0PROMERICA', 'WRAPPED'], struck: true })
    expect(markRows(['BCR', 'PROMERICA'])).toBe(3)
  })

  it('keeps BAC and adds the others after a plus, the first one on its line', () => {
    expect(wordmarkFor(['BAC', 'DAVIVIENDA', 'BCR'])).toEqual({ lines: ['BAC\u00a0+\u00a0DAVIVIENDA +\u00a0BCR', 'WRAPPED'], struck: false })
  })

  it('keeps a two-letter mark on the line of the name before it', () => {
    expect(wordmarkFor(['BAC', 'DAVIVIENDA', 'BN']).lines[0]).toBe('BAC\u00a0+\u00a0DAVIVIENDA\u00a0+\u00a0BN')
    expect(wordmarkFor(['BCR', 'BN', 'PROMERICA']).lines[0]).toBe('BAC\u00a0\u200aBCR\u00a0+\u00a0BN +\u00a0PROMERICA')
  })
})

describe('readForcedMarks', () => {
  it('reads known ids, takes anything else as a printed name, and is null without the parameter', () => {
    expect(readForcedMarks('?banks=bcr,bac')).toEqual(['BAC', 'BCR'])
    expect(readForcedMarks('?banks=Banco%20Popular%20y%20de%20Desarrollo%20Comunal,bn')).toEqual(['POPULAR', 'BN'])
    expect(readForcedMarks('?banks=')).toEqual([])
    expect(readForcedMarks('?demo=sample')).toBeNull()
  })
})
