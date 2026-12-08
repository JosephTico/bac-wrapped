import { describe, expect, it } from 'vitest'
import type { InterestConcept, ParsedStatement, StatementSet, Transaction } from '../domain/types'
import { BANK_CRC, CARD_A, CARD_B, bankRow, purchase, statementSet, tx } from './testing'
import { buildWrapped } from './wrapped'

const interest = (date: string, amount: number, concept: InterestConcept, direction: 'in' | 'out', extra: Partial<Transaction> = {}) =>
  tx({ date, amount, direction, kind: 'interest', interestConcept: concept, description: concept, ...extra })

/** One card statement per cut date, each holding its own rows; `loyalty` per statement when given. */
function cardYear(statements: { date: string; rows: Transaction[]; loyalty?: ParsedStatement['loyalty'] }[], accounts = [CARD_A]): StatementSet {
  const parsed: ParsedStatement[] = statements.map(({ date, rows, loyalty }) => ({
    fileName: `${date}.pdf`,
    kind: 'credit-card',
    statementDate: date,
    accounts,
    transactions: rows,
    controls: [],
    ...(loyalty ? { loyalty } : {}),
  }))
  return { statements: parsed, accounts, transactions: parsed.flatMap((s) => s.transactions) }
}

describe('card interest that stayed charged', () => {
  it('counts only the provisional interest the next statement did not reverse', () => {
    const set = cardYear([
      // Reverses December's provisional charge: belongs to the year before.
      { date: '2026-01-06', rows: [interest('2026-01-06', 5000, 'provisional-reversal', 'in'), interest('2026-01-06', 1000, 'provisional', 'out')] },
      // January's 1 000 reversed in full; February charges 2 000.
      { date: '2026-02-06', rows: [interest('2026-02-06', 1000, 'provisional-reversal', 'in'), interest('2026-02-06', 2000, 'provisional', 'out')] },
      // Only 500 of February's 2 000 reversed: 1 500 stayed. Plus interest charged outright.
      { date: '2026-03-06', rows: [interest('2026-03-06', 500, 'provisional-reversal', 'in'), interest('2026-03-06', 700, 'charged', 'out'), interest('2026-03-06', 3000, 'provisional', 'out')] },
      // March's 3 000 reversed in full; the last provisional 9 000 has no successor and is left out.
      { date: '2026-04-06', rows: [interest('2026-04-06', 3000, 'provisional-reversal', 'in'), interest('2026-04-06', 200, 'late', 'out'), interest('2026-04-06', 9000, 'provisional', 'out')] },
    ])
    expect(buildWrapped(set).bankCosts!.interest).toEqual({ crc: 1500 + 700 + 200, usd: 0, totalCrc: 2400 })
  })

  it('never lets an over-reversal go below zero, and skips a provisional whose successor is missing', () => {
    const set = cardYear([
      { date: '2026-01-06', rows: [interest('2026-01-06', 1000, 'provisional', 'out')] },
      // Reverses more than January charged: counts as zero, not as a credit.
      { date: '2026-02-06', rows: [interest('2026-02-06', 1500, 'provisional-reversal', 'in'), interest('2026-02-06', 4000, 'provisional', 'out')] },
      // March is missing: February's 4 000 has no successor.
      { date: '2026-04-06', rows: [interest('2026-04-06', 100, 'charged', 'out')] },
    ])
    expect(buildWrapped(set).bankCosts!.interest.totalCrc).toBe(100)
  })

  it('keeps currencies apart and converts what stayed at the charge’s rate', () => {
    const usd = { currency: 'USD' as const }
    const set = cardYear([
      { date: '2026-01-06', rows: [interest('2026-01-06', 10, 'provisional', 'out', usd)] },
      { date: '2026-02-06', rows: [interest('2026-02-06', 4, 'provisional-reversal', 'in', usd)] },
    ])
    const data = buildWrapped(set, { rates: { '2026-01-06': 500, '2026-02-06': 520 } })
    expect(data.bankCosts!.interest).toEqual({ crc: 0, usd: 6, totalCrc: 3000 })
  })

  it('pairs statements per card', () => {
    const b = { accountId: CARD_B.id }
    const set = cardYear(
      [
        { date: '2026-01-06', rows: [interest('2026-01-06', 1000, 'provisional', 'out'), interest('2026-01-06', 800, 'provisional', 'out', b)] },
        // Card A reverses all of it; card B reverses nothing.
        { date: '2026-02-06', rows: [interest('2026-02-06', 1000, 'provisional-reversal', 'in')] },
      ],
      [CARD_A, CARD_B],
    )
    expect(buildWrapped(set).bankCosts!.interest.totalCrc).toBe(800)
  })
})

describe('fee lines', () => {
  it('groups fees by the parser’s concept, largest first', () => {
    const fee = (date: string, amount: number, feeConcept: Transaction['feeConcept'], extra: Partial<Transaction> = {}) =>
      bankRow(date, amount, { kind: 'fee', feeConcept, description: 'COMISION', ...extra })
    const data = buildWrapped(
      statementSet([BANK_CRC], [fee('2026-02-01', 1000, 'min-balance'), fee('2026-03-01', 1000, 'min-balance'), fee('2026-04-01', 5000, 'annual-fee'), fee('2026-05-01', 300, 'atm'), fee('2026-05-02', 300, 'atm', { direction: 'in' })]),
    )
    expect(data.bankCosts!.feeLines).toEqual([
      { concept: 'annual-fee', count: 1, total: { crc: 5000, usd: 0, totalCrc: 5000 } },
      { concept: 'min-balance', count: 2, total: { crc: 2000, usd: 0, totalCrc: 2000 } },
    ])
    expect(data.bankCosts!.fees.totalCrc).toBe(7000)
  })
})

describe('rewards', () => {
  const loyalty = (plan: string, assigned: number, lateDeduction = 0, accountId = CARD_A.id) => [{ accountId, plan, assigned, lateDeduction }]

  it('sums each card’s plan over the year and values Cash Back at one colón a unit', () => {
    const set = cardYear(
      [
        { date: '2026-01-06', rows: [purchase('2026-01-03', 'TIENDA UNO_ SAN', 100000)], loyalty: [...loyalty('CASH BACK PREMIUM', 1000), ...loyalty('MILLAS PLUS CRED. INFINITE', 300, 0, CARD_B.id)] },
        { date: '2026-02-06', rows: [purchase('2026-02-03', 'TIENDA UNO_ SAN', 100000)], loyalty: [...loyalty('CASH BACK PREMIUM', 3000), ...loyalty('MILLAS PLUS CRED. INFINITE', 200, 50, CARD_B.id)] },
        // A statement of another year does not count.
        { date: '2025-12-06', rows: [], loyalty: loyalty('CASH BACK PREMIUM', 9999) },
      ],
      [CARD_A, CARD_B],
    )
    expect(buildWrapped(set).rewards!.plans).toEqual([
      { accountId: CARD_A.id, label: CARD_A.label, brand: 'VISA', plan: 'Cash Back Premium', kind: 'cashback', assigned: 4000, lateDeduction: 0, valueCrc: 4000, rate: 0.02 },
      { accountId: CARD_B.id, label: CARD_B.label, brand: 'MASTERCARD', plan: 'Millas Plus', kind: 'miles', assigned: 500, lateDeduction: 50, valueCrc: null, rate: null },
    ])
  })

  it('counts redemptions apart from payments and refunds', () => {
    const redemption = tx({ date: '2026-02-10', amount: 20000, direction: 'in', kind: 'points-redemption', description: 'PAGO RED PUNTOS COLO12345' })
    const set = cardYear([
      { date: '2026-02-06', rows: [purchase('2026-02-03', 'TIENDA UNO_ SAN', 50000), redemption], loyalty: loyalty('MEMBERSHIP REWARDS', 120) },
    ])
    const data = buildWrapped(set)
    expect(data.rewards).toEqual({
      plans: [expect.objectContaining({ plan: 'Membership Rewards', kind: 'points', valueCrc: null, rate: null })],
      redeemed: { count: 1, total: { crc: 20000, usd: 0, totalCrc: 20000 } },
    })
    // The redemption is neither a refund nor money the person paid.
    expect(data.totals.spent.totalCrc).toBe(50000)
    expect(data.cards).toBeNull()
  })

  it('is null without a plan that assigned units', () => {
    expect(buildWrapped(cardYear([{ date: '2026-02-06', rows: [purchase('2026-02-03', 'TIENDA UNO_ SAN', 1000)], loyalty: loyalty('CASH BACK', 0) }])).rewards).toBeNull()
  })
})
