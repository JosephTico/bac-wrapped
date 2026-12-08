/** Loyalty plans of the cards and the points turned into money. */

import type { StatementSet } from '../domain/types'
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

/**
 * Per card: units assigned and deducted over the statements cut in `year`,
 * their money value when the unit has one, and that value over the card's
 * purchases (`spendCrc`, keyed by account). Null without a plan that assigned
 * units.
 */
export function buildRewards(
  set: StatementSet,
  year: number,
  spendCrc: Map<string, number>,
  toCrc: (tx: StatementSet['transactions'][number]) => number,
): RewardsInsight | null {
  const perAccount = new Map<string, { plan: string; assigned: number; lateDeduction: number }>()
  for (const statement of set.statements) {
    if (!statement.statementDate.startsWith(`${year}-`)) continue
    for (const period of statement.loyalty ?? []) {
      const entry = perAccount.get(period.accountId)
      if (entry) {
        entry.assigned += period.assigned
        entry.lateDeduction += period.lateDeduction
        entry.plan = period.plan
      } else {
        perAccount.set(period.accountId, { plan: period.plan, assigned: period.assigned, lateDeduction: period.lateDeduction })
      }
    }
  }

  const accounts = new Map(set.accounts.map((account) => [account.id, account]))
  const plans: RewardsPlan[] = []
  for (const [accountId, entry] of perAccount) {
    if (entry.assigned < 1) continue
    const account = accounts.get(accountId)
    const kind = planKind(entry.plan)
    const valueCrc = kind === 'cashback' ? entry.assigned * CRC_PER_CASHBACK_UNIT : null
    const spend = spendCrc.get(accountId) ?? 0
    plans.push({
      accountId,
      label: account?.label ?? accountId,
      ...(account?.brand ? { brand: account.brand } : {}),
      plan: planName(entry.plan),
      kind,
      assigned: entry.assigned,
      lateDeduction: entry.lateDeduction,
      valueCrc,
      rate: valueCrc !== null && spend > 0 ? Math.min(1, valueCrc / spend) : null,
    })
  }
  if (!plans.length) return null
  plans.sort((a, b) => b.assigned - a.assigned)

  const redemptions = set.transactions.filter((tx) => tx.kind === 'points-redemption')
  const total = emptySum()
  for (const tx of redemptions) addTo(total, tx.currency, tx.amount, toCrc(tx))
  return { plans, redeemed: redemptions.length ? { count: redemptions.length, total: toDual(total) } : null }
}
