import type { ExtractedBalance, ExtractedRow, ExtractedStatement } from '../../ai/extract-contract'
import type { ControlTotal, Currency } from '../../domain/types'

/** A check on one reading, before it is tied to an account id. */
export interface Check {
  label: ControlTotal['label']
  /** Last four digits of the account or card the check is about; null for the whole statement. */
  digits: string | null
  currency: Currency
  /** In cents: the printed figure (for `dates` and `rows`, what a right reading has, ×100). */
  expected: number
  /** In cents: what the rows give. */
  actual: number
}

const cents = (amount: number) => Math.round(Math.abs(amount) * 100)
export const lastDigits = (text: string | null) => (text ?? '').replace(/\D/g, '').slice(-4)

type Sum = (rows: readonly ExtractedRow[]) => number
type Pick = (row: ExtractedRow) => boolean

const total = (rows: readonly ExtractedRow[], pick: Pick) => rows.reduce((sum, row) => sum + (pick(row) ? cents(row.amount) : 0), 0)
const is = (...kinds: ExtractedRow['kind'][]): Pick => (row) => kinds.includes(row.kind)
const out: Sum = (rows) => total(rows, (row) => row.direction === 'out')
const into: Sum = (rows) => total(rows, (row) => row.direction === 'in')

/** Credits printed in a card's purchase section: refunds and the bank's reward credits. */
const purchaseCredits: Sum = (rows) => total(rows, (row) => row.direction === 'in' && (row.kind === 'refund' || row.kind === 'points-redemption'))

/**
 * What a card's printed purchases total can stand for. Card layouts differ in
 * what the total holds: BAC's nets the section's refunds and leaves the IVA
 * out, Promerica's adds the IVA and the bank's own products. A printed total
 * passes when one of these gives it to the cent; measured on the experiment's
 * answers, every one of them is needed by some right reading.
 */
const CARD_PURCHASES: Sum[] = [
  (rows) => total(rows, is('purchase')) - purchaseCredits(rows),
  (rows) => total(rows, is('purchase', 'tax')) - purchaseCredits(rows),
  (rows) => total(rows, (row) => row.direction === 'out' && (row.kind === 'purchase' || row.kind === 'tax' || row.kind === 'other')) - purchaseCredits(rows),
  (rows) => total(rows, (row) => row.direction === 'out' && row.kind !== 'interest') - purchaseCredits(rows),
  (rows) => total(rows, is('purchase')),
]

/** A reading row after the mapper's merge: a split payment carries the interest part it absorbed. */
export interface CheckedRow extends ExtractedRow {
  splitInterest?: number
}

const paid = (row: CheckedRow) => row.direction === 'in' && row.kind === 'card-payment'
const redeemed = (row: CheckedRow) => row.direction === 'in' && row.kind === 'points-redemption'
/** The principal column of payments: what a model gives when it reads only the first column of the printed total. */
const principal: Sum = (rows) => (rows as readonly CheckedRow[]).reduce((sum, row) => sum + (paid(row) ? cents(row.amount) - cents(row.splitInterest ?? 0) : 0), 0)

/**
 * What a card's printed payments total can stand for, on rows whose split
 * payments are merged: the payments, or their principal column, with or
 * without redeemed points; or every credit but interest. No identity adds
 * interest credits to payments: that would pass a split the merge could not
 * see (payment plus an interest credit on another date). It costs Davivienda
 * the readings whose printed total holds the reversal its payments table
 * repeats: one or two right readings per model on the experiment.
 */
const CARD_PAYMENTS: Sum[] = [
  (rows) => total(rows, paid),
  (rows) => total(rows, (row) => paid(row) || redeemed(row)),
  principal,
  (rows) => principal(rows) + total(rows, redeemed),
  (rows) => total(rows, (row) => row.direction === 'in' && row.kind !== 'interest'),
]

/** The candidate equal to the printed figure, else the first (the most common meaning). */
function bestOf(candidates: readonly Sum[], rows: readonly ExtractedRow[], expected: number): number {
  const values = candidates.map((candidate) => candidate(rows))
  return values.find((value) => value === expected) ?? values[0]
}

const DAY = 86_400_000
/** Card rows may be dated by the purchase, weeks before the period opens; nothing is dated after the cut. */
const DAYS_BEFORE = 45
const DAYS_AFTER = 3

function inPeriod(statement: ExtractedStatement, date: string): boolean {
  const end = Date.parse(statement.period_end)
  const start = statement.period_start ? Date.parse(statement.period_start) : end - 31 * DAY
  const at = Date.parse(date)
  return at >= start - DAYS_BEFORE * DAY && at <= end + DAYS_AFTER * DAY
}

/**
 * The checks one answer can be held to with what it prints itself, one list per
 * statement (same order):
 * - accounts: per account and currency, the printed debits, credits and closing
 *   balance (opening plus credits minus debits) against the rows;
 * - cards: per card and currency, the printed purchases and payments against the
 *   identities above. A card's closing balance is not checked: it also holds
 *   instalments, interest and earlier balances, and on the experiment it failed
 *   on right readings of every card layout;
 * - every row dated inside the period (with room for card purchases dated earlier);
 * - `rows`: nothing dropped by the server, and at least one printed figure in the
 *   whole answer (an answer with none cannot be trusted).
 * A balance is checked against the rows of every statement of the same kind with
 * its digits and currency: models split one statement's accounts differently.
 */
export function checkAnswer(statements: readonly ExtractedStatement[], dropped = 0): Check[][] {
  const lists = statements.map((statement) => {
    const card = statement.statement_kind === 'credit-card'
    const checks: Check[] = []
    const sameKind = statements.filter((other) => other.statement_kind === statement.statement_kind).flatMap((other) => other.rows)
    for (const balance of statement.balances) {
      const rows = rowsOf(balance, statement.rows, sameKind)
      const base = { digits: lastDigits(balance.account_last_digits) || null, currency: balance.currency }
      if (balance.total_out !== null) {
        const expected = cents(balance.total_out)
        checks.push({ ...base, label: card ? 'purchases' : 'debits', expected, actual: card ? bestOf(CARD_PURCHASES, rows, expected) : out(rows) })
      }
      if (balance.total_in !== null) {
        const expected = cents(balance.total_in)
        checks.push({ ...base, label: card ? 'payments' : 'credits', expected, actual: card ? bestOf(CARD_PAYMENTS, rows, expected) : into(rows) })
      }
      if (!card && balance.opening_balance !== null && balance.closing_balance !== null) {
        const expected = Math.round(balance.closing_balance * 100)
        checks.push({ ...base, label: 'balance', expected, actual: Math.round(balance.opening_balance * 100) + into(rows) - out(rows) })
      }
    }
    const currency: Currency = statement.balances[0]?.currency ?? statement.rows[0]?.currency ?? 'CRC'
    const inside = statement.rows.filter((row) => inPeriod(statement, row.date)).length
    checks.push({ label: 'dates', digits: null, currency, expected: statement.rows.length * 100, actual: inside * 100 })
    return checks
  })
  const figures = lists.some((checks) => checks.some((check) => check.label !== 'dates'))
  for (const [index, checks] of lists.entries()) {
    const currency = checks[0].currency
    checks.push({ label: 'rows', digits: null, currency, expected: 0, actual: (dropped + (figures ? 0 : 1)) * 100 })
    if (index > 0) checks.pop()
  }
  return lists
}

/** The balance entry's rows: its currency, and its digits when it names an account the rows name too. */
function rowsOf(balance: ExtractedBalance, own: readonly ExtractedRow[], sameKind: readonly ExtractedRow[]): ExtractedRow[] {
  const digits = lastDigits(balance.account_last_digits)
  const byDigits = digits ? sameKind.filter((row) => row.currency === balance.currency && lastDigits(row.account_last_digits) === digits) : []
  return byDigits.length > 0 ? byDigits : own.filter((row) => row.currency === balance.currency)
}

/** How many checks fail: the measure readings are compared by. */
export function failures(checks: readonly (readonly Check[])[] | readonly Check[]): number {
  return checks.flat().filter((check) => check.expected !== check.actual).length
}
