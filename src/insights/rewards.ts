/** Loyalty plans of the cards and the points turned into money. */

import type { StatementSet, Transaction } from '../domain/types'
import { dayNumber } from './dates'
import { addTo, emptySum, toDual } from './money'
import { titleCase } from './normalize'
import type { RewardsInsight, RewardsPlan } from './types'

/**
 * Colones one Cash Back unit is worth. BAC Credomatic's programme rules,
 * `Reglamento Programa Tarjeta Cash Back Premium` (April 2026), section 1.b:
 * "Un punto CashBack es igual a ₵1 colón costarricense" (the June 2022 Cash
 * Back and Cash Back BIO rules say the same). Miles and other points have no
 * published money value.
 */
const CRC_PER_CASHBACK_UNIT = 1

/** A statement's successor arrives about a month later; a longer gap means one is missing. */
const MAX_STATEMENT_GAP_DAYS = 45

/** Card tier and product words printed after the plan's own name: `MILLAS PLUS CRED. INFINITE` → `MILLAS PLUS`. */
const TIER_TAIL = /\s+(?:CRED\b\.?|CREDITO|INFINITE|SIGNATURE|PLATINUM|PLATINO|GOLD|ORO|CLASICA|CLASSIC|BLACK|WORLD|ELITE|VISA|MASTERCARD|AMEX)\b.*$/i

function planKind(plan: string): RewardsPlan['kind'] {
  if (/CASH\s*BACK/i.test(plan)) return 'cashback'
  if (/MILLA|MILES/i.test(plan)) return 'miles'
  return 'points'
}

/** `CASH BACK PREMIUM` → `Cash Back Premium`. */
function planName(plan: string): string {
  return titleCase(plan.replace(TIER_TAIL, '').trim() || plan.trim())
}

/** One card purchase or refund, signed, in colones-equivalent. */
export interface CardSpend {
  accountId: string
  date: string
  crc: number
}

interface Cut {
  date: string
  plan: string
  balance: number
  lateDeduction: number
}

/**
 * Per card, from the balances its statements printed (`Asignados` is a
 * running balance, not a period's earnings): the year-end balance, the units
 * earned over the year as documented on `RewardsPlan.earned`, their colones
 * value when the unit has one, and that value over the card's purchases in the
 * periods the estimate covers. `redeemed` is the `points-redemption` rows.
 * Null without a plan that earned or holds a unit.
 */
export function buildRewards(
  set: StatementSet,
  year: number,
  spend: CardSpend[],
  toCrc: (tx: Transaction) => number,
): RewardsInsight | null {
  const cuts = new Map<string, Map<string, Cut>>()
  for (const statement of set.statements) {
    for (const period of statement.loyalty ?? []) {
      let byDate = cuts.get(period.accountId)
      if (!byDate) {
        byDate = new Map()
        cuts.set(period.accountId, byDate)
      }
      byDate.set(statement.statementDate, {
        date: statement.statementDate,
        plan: period.plan,
        balance: period.balance,
        lateDeduction: period.lateDeduction,
      })
    }
  }

  const accounts = new Map(set.accounts.map((account) => [account.id, account]))
  const plans: RewardsPlan[] = []
  for (const [accountId, byDate] of cuts) {
    const series = [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1))
    const inYear = series.filter((cut) => cut.date.startsWith(`${year}-`))
    if (!inYear.length) continue
    let earned = 0
    let lateDeduction = 0
    const covered: [from: string, to: string][] = []
    for (const cut of inYear) {
      lateDeduction += cut.lateDeduction
      const previous = series[series.indexOf(cut) - 1]
      // Without the cut before it, or after a missing statement, the balance's origin is unknown.
      if (!previous || dayNumber(cut.date) - dayNumber(previous.date) > MAX_STATEMENT_GAP_DAYS) continue
      const rise = cut.balance - previous.balance
      // A fall is a redemption: what is there now accrued after it.
      earned += rise >= 0 ? rise : cut.balance
      covered.push([previous.date, cut.date])
    }
    const last = inYear.at(-1)!
    if (earned < 1 && last.balance < 1) continue

    const kind = planKind(last.plan)
    const unit = kind === 'cashback' ? CRC_PER_CASHBACK_UNIT : null
    const valueCrc = unit === null ? null : earned * unit
    const coveredSpend = spend
      .filter((row) => row.accountId === accountId && covered.some(([from, to]) => row.date > from && row.date <= to))
      .reduce((sum, row) => sum + row.crc, 0)
    const account = accounts.get(accountId)
    plans.push({
      accountId,
      label: account?.label ?? accountId,
      ...(account?.brand ? { brand: account.brand } : {}),
      plan: planName(last.plan),
      kind,
      balance: last.balance,
      earned,
      lateDeduction,
      valueCrc,
      balanceCrc: unit === null ? null : last.balance * unit,
      rate: valueCrc !== null && coveredSpend > 0 ? Math.min(1, valueCrc / coveredSpend) : null,
    })
  }
  if (!plans.length) return null
  plans.sort((a, b) => b.earned - a.earned || b.balance - a.balance)

  const redemptions = set.transactions.filter((tx) => tx.kind === 'points-redemption')
  const total = emptySum()
  for (const tx of redemptions) addTo(total, tx.currency, tx.amount, toCrc(tx))
  return { plans, redeemed: redemptions.length ? { count: redemptions.length, total: toDual(total) } : null }
}
