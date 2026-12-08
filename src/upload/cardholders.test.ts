import { describe, expect, it } from 'vitest'
import type { Cardholder } from '../domain/types'
import { cardholderDetail, excludedAmong, setIncluded } from './cardholders'

const person = (key: string, principal = false, purchases = 10): Cardholder => ({
  key,
  name: key,
  cards: ['0000'],
  principal,
  purchases,
})

const ana = person('ANA MORA', true)
const luis = person('LUIS MORA')
const eva = person('EVA SOTO')

describe('setIncluded', () => {
  it('leaves a person out when unchecked and brings them back when checked', () => {
    const without = setIncluded([], luis.key, false)
    expect(without).toEqual([luis.key])
    expect(setIncluded(without, luis.key, true)).toEqual([])
  })

  it('does not list a person twice', () => {
    expect(setIncluded([luis.key], luis.key, false)).toEqual([luis.key])
  })
})

describe('excludedAmong', () => {
  it('keeps a row unchecked when more files add another person', () => {
    const excluded = [luis.key]
    expect(excludedAmong(excluded, [ana, luis])).toBe(excluded)
    expect(excludedAmong(excluded, [ana, luis, eva])).toBe(excluded)
  })

  it('forgets a person whose files were removed, so they come back included', () => {
    const afterRemoval = excludedAmong([luis.key, eva.key], [ana, eva])
    expect(afterRemoval).toEqual([eva.key])
    expect(excludedAmong(afterRemoval, [ana, luis, eva])).toEqual([eva.key])
  })

  it('leaves nobody out once fewer than two people remain and the choice is gone', () => {
    expect(excludedAmong([ana.key], [ana])).toEqual([])
    expect(excludedAmong([ana.key], [])).toEqual([])
  })

  it('can leave everyone out while the choice is on screen', () => {
    expect(excludedAmong([ana.key, luis.key], [ana, luis])).toEqual([ana.key, luis.key])
  })
})

describe('cardholderDetail', () => {
  it('says who holds the account and counts the purchases', () => {
    expect(cardholderDetail(person('A', true, 214))).toBe('Titular · 214 compras')
    expect(cardholderDetail(person('B', false, 37))).toBe('Tarjeta adicional · 37 compras')
  })

  it('agrees in number with one purchase and with none', () => {
    expect(cardholderDetail(person('B', false, 1))).toBe('Tarjeta adicional · 1 compra')
    expect(cardholderDetail(person('B', false, 0))).toBe('Tarjeta adicional · 0 compras')
  })
})
