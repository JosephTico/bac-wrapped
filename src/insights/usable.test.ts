import { describe, expect, it } from 'vitest'
import type { StatementSet, Transaction } from '../domain/types'
import { BANK_CRC, CARD_A, bankRow, purchase, statementSet } from './testing'
import { usableSet } from './usable'
import { buildWrapped } from './wrapped'

/** One card statement for March 2026 and one account statement for March 2026, holding `rows`. */
function march(rows: Transaction[]): StatementSet {
  const set = statementSet([CARD_A, BANK_CRC], rows)
  return {
    ...set,
    statements: set.statements.map((statement) => ({ ...statement, periodStart: '2026-03-01', statementDate: '2026-03-31' })),
  }
}

const descriptions = (set: StatementSet) => set.transactions.map((tx) => tx.description)

describe('usableSet', () => {
  it('drops a row dated outside every period of its account, and keeps posting lag', () => {
    const set = march([
      purchase('2026-03-10', 'IN PERIOD', 1000),
      purchase('2026-01-20', 'POSTED LATE', 1000),
      purchase('2026-04-05', 'NEXT BUSINESS DAY', 1000),
      purchase('2062-03-10', 'MISREAD YEAR', 1000),
      purchase('2025-03-10', 'LAST YEAR', 1000),
      purchase('2026-04-20', 'AFTER THE CUT', 1000),
    ])
    expect(descriptions(usableSet(set))).toEqual(['IN PERIOD', 'POSTED LATE', 'NEXT BUSINESS DAY'])
  })

  it('drops a date that does not exist', () => {
    const set = march([purchase('2026-02-30', 'NO SUCH DAY', 1000), purchase('2026-3-10', 'NOT ISO', 1000), purchase('2026-03-10', 'KEPT', 1000)])
    expect(descriptions(usableSet(set))).toEqual(['KEPT'])
  })

  it('keeps every date when the statement prints no period start', () => {
    const set = statementSet([CARD_A], [purchase('2025-06-10', 'OLD', 1000), purchase('2026-03-10', 'NEW', 1000)])
    expect(descriptions(usableSet(set))).toEqual(['OLD', 'NEW'])
  })

  it('drops a row with no money or no description', () => {
    const set = march([
      purchase('2026-03-10', 'ZERO', 0),
      purchase('2026-03-11', 'NOT A NUMBER', Number.NaN),
      purchase('2026-03-12', 'NEGATIVE', -500),
      purchase('2026-03-13', '  ', 1000),
      bankRow('2026-03-14', 1000, { kind: 'transfer', description: '' }),
      purchase('2026-03-15', 'KEPT', 1000),
    ])
    expect(descriptions(usableSet(set))).toEqual(['KEPT'])
  })

  it('gives a bank account row its account’s currency, and keeps a card row’s', () => {
    const set = march([
      bankRow('2026-03-10', 25000, { kind: 'transfer', description: 'SWAPPED', currency: 'USD' }),
      purchase('2026-03-11', 'CARD IN DOLLARS', 25, { currency: 'USD' }),
    ])
    expect(usableSet(set).transactions.map((tx) => tx.currency)).toEqual(['CRC', 'USD'])
  })

  it('returns the set itself when every row is usable', () => {
    const set = march([purchase('2026-03-10', 'IN PERIOD', 1000)])
    expect(usableSet(set)).toBe(set)
  })
})

describe('buildWrapped on a misread statement', () => {
  it('keeps the year, totals and merchants free of the bad rows', () => {
    const data = buildWrapped(
      march([
        purchase('2026-03-10', 'TIENDA UNO_ SAN', 10000, { place: 'JOSE_ CRI' }),
        purchase('2026-03-12', 'TIENDA UNO_ SAN', 5000, { place: 'JOSE_ CRI' }),
        purchase('2062-03-10', 'TIENDA DOS', 9_000_000),
        purchase('2062-03-11', 'TIENDA DOS', 9_000_000),
        purchase('2062-03-12', 'TIENDA DOS', 9_000_000),
        purchase('2026-03-13', '', 70000),
        purchase('2026-03-14', 'TIENDA TRES', 0),
      ]),
    )
    expect(data.year).toBe(2026)
    expect(data.totals).toMatchObject({ purchases: 2, merchants: 1, spent: { crc: 15000, usd: 0, totalCrc: 15000 } })
  })
})
