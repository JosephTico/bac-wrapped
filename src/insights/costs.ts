/** Bank costs: card interest that stayed charged, fees by concept, interest earned. */

import type { StatementSet, Transaction } from '../domain/types'
import { dayNumber } from './dates'
import { addTo, emptySum, toDual, type MoneySum } from './money'
import type { BankCostsInsight } from './types'

type ToCrc = (tx: Transaction) => number
type FeeConcept = BankCostsInsight['feeLines'][number]['concept']

/** A statement's successor arrives about a month later; a longer gap means one is missing. */
const MAX_STATEMENT_GAP_DAYS = 45

/**
 * How a card interest row enters the year's interest: the period's
 * provisional charge, the next statement's reversal of it, or anything else
 * (charged, late, overdue, other reversals), which counts as printed.
 */
function interestRole(tx: Transaction): 'provisional' | 'provisional-reversal' | 'as-printed' {
  if (tx.interestConcept === 'provisional' || tx.interestConcept === 'provisional-reversal') return tx.interestConcept
  return 'as-printed'
}

/** Provisional interest or its reversal on one statement, per currency, with the colones it was booked at. */
interface Booked {
  CRC: { amount: number; crc: number }
  USD: { amount: number; crc: number }
}

function booked(): Booked {
  return { CRC: { amount: 0, crc: 0 }, USD: { amount: 0, crc: 0 } }
}

/**
 * Card interest that stayed charged, per the rule on `BankCostsInsight.interest`.
 * Statements are taken per card account in date order, among those cut in `year`.
 */
export function cardInterest(set: StatementSet, year: number, toCrc: ToCrc): MoneySum {
  const total = emptySum()
  const perAccount = new Map<string, { date: string; provisional: Booked; reversal: Booked }[]>()
  const seen = new Set<string>()
  for (const statement of [...set.statements].sort((a, b) => (a.statementDate < b.statementDate ? -1 : 1))) {
    if (statement.kind !== 'credit-card' || !statement.statementDate.startsWith(`${year}-`)) continue
    for (const account of statement.accounts) {
      const id = `${account.id}|${statement.statementDate}`
      if (seen.has(id)) continue
      seen.add(id)
      const entry = { date: statement.statementDate, provisional: booked(), reversal: booked() }
      for (const tx of statement.transactions) {
        if (tx.accountId !== account.id || tx.kind !== 'interest') continue
        const concept = interestRole(tx)
        const sign = tx.direction === 'out' ? 1 : -1
        if (concept === 'as-printed') {
          addTo(total, tx.currency, sign * tx.amount, sign * toCrc(tx))
          continue
        }
        const slot = (concept === 'provisional' ? entry.provisional : entry.reversal)[tx.currency]
        // A reversal is a credit and a provisional charge a debit; either may come signed the other way.
        const towards = concept === 'provisional' ? sign : -sign
        slot.amount += towards * tx.amount
        slot.crc += towards * toCrc(tx)
      }
      const list = perAccount.get(account.id)
      if (list) list.push(entry)
      else perAccount.set(account.id, [entry])
    }
  }
  for (const statements of perAccount.values()) {
    for (let i = 0; i + 1 < statements.length; i++) {
      const [current, next] = [statements[i], statements[i + 1]]
      if (dayNumber(next.date) - dayNumber(current.date) > MAX_STATEMENT_GAP_DAYS) continue
      for (const currency of ['CRC', 'USD'] as const) {
        const charged = current.provisional[currency]
        const left = Math.max(0, charged.amount - next.reversal[currency].amount)
        if (left > 0 && charged.amount > 0) addTo(total, currency, left, (charged.crc * left) / charged.amount)
      }
    }
  }
  return total
}

export function buildBankCosts(
  set: StatementSet,
  year: number,
  isCard: (tx: Transaction) => boolean,
  toCrc: ToCrc,
): BankCostsInsight | null {
  const fees = emptySum()
  const earned = emptySum()
  const lines = new Map<FeeConcept, { count: number; sum: MoneySum }>()
  const add = (sum: MoneySum, tx: Transaction, sign: number) => addTo(sum, tx.currency, sign * tx.amount, sign * toCrc(tx))
  for (const tx of set.transactions) {
    if (tx.kind === 'fee') {
      const sign = tx.direction === 'out' ? 1 : -1
      add(fees, tx, sign)
      const concept = tx.feeConcept ?? 'other'
      let line = lines.get(concept)
      if (!line) {
        line = { count: 0, sum: emptySum() }
        lines.set(concept, line)
      }
      if (sign > 0) line.count += 1
      add(line.sum, tx, sign)
    } else if (tx.kind === 'interest' && !isCard(tx)) {
      add(earned, tx, tx.direction === 'in' ? 1 : -1)
    }
  }
  const feeLines = [...lines]
    .map(([concept, line]) => ({ concept, count: line.count, total: toDual(line.sum) }))
    .filter((line) => line.total.totalCrc > 0)
    .sort((a, b) => b.total.totalCrc - a.total.totalCrc)
  const costs = { interest: toDual(cardInterest(set, year, toCrc)), fees: toDual(fees), feeLines, interestEarned: toDual(earned) }
  if (!costs.interest.totalCrc && !costs.fees.totalCrc && !costs.interestEarned.totalCrc) return null
  return costs
}
