import { describe as suite, expect, it } from 'vitest'
import { formatPercent } from '../../format'
import type { CardStat } from '../../insights/types'
import { cards, describe } from './copy'

/** An invented card; each test changes what it is about. */
function card(over: Partial<CardStat>): CardStat {
  return {
    accountId: 'cc:0000',
    label: 'MASTERCARD ···0000',
    bank: 'bac',
    kind: 'credit',
    brand: 'MASTERCARD',
    count: 10,
    total: { crc: 100_000, usd: 0, totalCrc: 100_000 },
    share: 0.7,
    topMerchant: 'Soda La Esquina',
    ...over,
  }
}

const debit = card({ accountId: 'bank:bcr:1111', label: 'Débito ···1111', bank: 'bcr', kind: 'debit', brand: undefined, share: 0.3 })

suite('cards on the poster', () => {
  it('names a debit card without a brand as a debit card', () => {
    expect(cards([card({}), debit], ['bac']).map((entry) => entry.name)).toEqual(['MASTERCARD', 'Débito'])
  })

  it('says whose each card is when the year holds more than one bank, and never prints a digit', () => {
    const labelled = [card({ label: 'BAC · MASTERCARD ···0000' }), { ...debit, label: 'BCR · Débito ···1111' }]
    const names = cards(labelled, ['bac', 'bcr']).map((entry) => entry.name)
    expect(names).toEqual(['BAC · MASTERCARD', 'BCR · Débito'])
    expect(names.join(' ')).not.toMatch(/\d/)
  })
})

suite('cards read aloud', () => {
  it('calls a debit card a debit card', () => {
    expect(describe([card({}), debit], ['bac'])).toBe(
      `Tu tarjeta más usada es la MASTERCARD: pagaste con ella el ${formatPercent(0.7)} de lo que gastaste con tarjeta. Después sigue la de débito con el ${formatPercent(0.3)}.`,
    )
  })

  it('tells the banks apart, most used first, and names a credit card that has no brand', () => {
    const plain = card({ accountId: 'cc:promerica:2222', label: 'Promerica · Crédito ···2222', bank: 'promerica', brand: undefined, share: 0.2 })
    expect(describe([plain, { ...debit, share: 0.5 }, card({ share: 0.3 })], ['bac', 'bcr', 'promerica'])).toBe(
      `Tu tarjeta más usada es la de débito del BCR: pagaste con ella el ${formatPercent(0.5)} de lo que gastaste con tarjeta. Después siguen la MASTERCARD del BAC con el ${formatPercent(0.3)} y la de crédito de Promerica con el ${formatPercent(0.2)}.`,
    )
  })
})
