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
    bank: 'bac',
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
  /** Monthly card statements cut on the 6th, each printing the plan's running balance. */
  function balances(series: (number | null)[], options: { plan?: string; start?: string; spend?: number; account?: typeof CARD_A; extra?: Transaction[] } = {}) {
    const { plan = 'CASH BACK PREMIUM', start = '2026-01', spend = 0, account = CARD_A, extra = [] } = options
    const [year, month] = start.split('-').map(Number)
    const statements = series.flatMap((balance, i) => {
      if (balance === null) return []
      const m = month + i
      const date = `${year + Math.floor((m - 1) / 12)}-${String(((m - 1) % 12) + 1).padStart(2, '0')}-06`
      const rows = spend ? [purchase(date.replace(/-06$/, '-03'), 'TIENDA UNO_ SAN', spend, { accountId: account.id })] : []
      return [{ date, rows, loyalty: [{ accountId: account.id, plan, balance, lateDeduction: 0 }] }]
    })
    if (extra.length) statements.at(-1)!.rows.push(...extra)
    return buildWrapped(cardYear(statements, [account]))
  }

  it('counts every rise as earned and keeps the last balance', () => {
    const data = balances([1000, 1500, 2100, 2100, 3000], { start: '2025-12', spend: 10000 })
    expect(data.rewards!.plans).toEqual([
      {
        accountId: CARD_A.id,
        label: CARD_A.label,
        brand: 'VISA',
        plan: 'Cash Back Premium',
        kind: 'cashback',
        balance: 3000,
        earned: 2000,
        lateDeduction: 0,
        valueCrc: 2000,
        balanceCrc: 3000,
        // Four covered periods with 10 000 of purchases each.
        rate: 0.05,
      },
    ])
  })

  it('counts what is there after a fall as earned since the redemption', () => {
    const redemption = tx({ date: '2026-03-04', amount: 1800, direction: 'in', kind: 'points-redemption', description: 'PAGO RED PUNTOS COLO12345' })
    const data = balances([1000, 1800, 300, 900], { start: '2025-12', extra: [redemption] })
    // +800, then a fall to 300 (all earned after the redemption), then +600.
    expect(data.rewards!.plans[0]).toMatchObject({ balance: 900, earned: 1700 })
    expect(data.rewards!.redeemed).toEqual({ count: 1, total: { crc: 1800, usd: 0, totalCrc: 1800 } })
    // The redemption is neither a purchase, a refund nor a payment by the person.
    expect(data.totals.spent.totalCrc).toBe(0)
  })

  it('does not count the first balance of the year without the statement before it', () => {
    expect(balances([5000, 5000, 5600], { plan: 'MILLAS PLUS CRED. INFINITE' }).rewards!.plans[0]).toMatchObject({
      plan: 'Millas Plus',
      kind: 'miles',
      balance: 5600,
      earned: 600,
      valueCrc: null,
      balanceCrc: null,
      rate: null,
    })
  })

  it('breaks the chain at a missing statement', () => {
    // March is missing: April's rise over February is not attributed.
    expect(balances([100, 200, null, 900, 1000], { start: '2025-12' }).rewards!.plans[0].earned).toBe(100 + 100)
  })

  it('lists a plan that emptied, and drops one that never held a unit', () => {
    expect(balances([300, 100, 100, 0, 0], { plan: 'MEMBERSHIP REWARDS', start: '2025-12' }).rewards!.plans[0]).toMatchObject({
      kind: 'points',
      balance: 0,
      earned: 100,
    })
    expect(balances([0, 0, 0], { start: '2025-12' }).rewards).toBeNull()
  })
})
