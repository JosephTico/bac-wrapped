import type { TransactionKind } from '../domain/types'
import { plain } from './fees'

/** A product of the bank itself: money the person moves to savings, not spending. */
const OWN_SAVINGS = /\bAHORROS?\b/

/**
 * A credit the bank grants as a reward: cash back, a promotion, a bonus or
 * points. A merchant's refund names the merchant instead.
 */
const REWARD = /\bCASH ?BACK\b|\bPROMO\w*|\bPREMIA\b|\bBONIFICACI\w*|\bBONO\b|\bRECOMPENSA\w*|\bREINTEGRO\b|\bPUNTOS\b/

/**
 * The kind of a row in a card's purchases section. The section's printed
 * total includes every row, so the purchases control sums the section, not
 * the `purchase` rows.
 */
export function purchaseSectionKind(description: string, cents: number): TransactionKind {
  const text = plain(description)
  if (OWN_SAVINGS.test(text)) return 'other'
  if (cents < 0) return REWARD.test(text) ? 'points-redemption' : 'refund'
  return 'purchase'
}
