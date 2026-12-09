import type { Account, StatementSet, Transaction } from '../domain/types'
import { dayNumber, isoFromDay } from './dates'

/**
 * Days a row may sit after its statement's cut date: accounts print a few
 * movements dated on the next business day.
 */
const LATE_DAYS = 7

/** Days a card row may sit before its period: a purchase posted weeks after it was made. */
const EARLY_DAYS = 62

/**
 * The rows the insights can use. A statement read with AI can misread a few
 * rows, and one bad row must not become a story:
 * - a row whose date is not a real date, or that falls outside every period
 *   of its account's statements (a misread year), is dropped;
 * - a row with no money (zero, negative or not a number) is dropped;
 * - a row with an empty description is dropped: every row a statement
 *   prints has one, so it is a reading of a blank line;
 * - a row on a bank account in the other currency takes the account's
 *   currency: an account holds one currency, so the label was misread, not
 *   the amount. A card holds both, so its rows are kept as read.
 */
export function usableSet(set: StatementSet): StatementSet {
  const accounts = new Map<string, Account>()
  const windows = new Map<string, [number, number][]>()
  for (const statement of set.statements) {
    const end = dayNumber(statement.statementDate) + LATE_DAYS
    const start = statement.periodStart ? dayNumber(statement.periodStart) - EARLY_DAYS : -Infinity
    for (const account of statement.accounts) {
      accounts.set(account.id, account)
      windows.set(account.id, [...(windows.get(account.id) ?? []), [start, end]])
    }
  }
  for (const account of set.accounts) accounts.set(account.id, account)

  const inPeriod = (tx: Transaction) => {
    const day = dayNumber(tx.date)
    const periods = windows.get(tx.accountId)
    return !periods || periods.some(([start, end]) => day >= start && day <= end)
  }

  const transactions: Transaction[] = []
  for (const tx of set.transactions) {
    if (!isRealDate(tx.date) || !inPeriod(tx)) continue
    if (!(tx.amount > 0) || !Number.isFinite(tx.amount)) continue
    if (tx.description.trim() === '') continue
    const account = accounts.get(tx.accountId)
    const currency = account?.kind === 'bank-account' ? account.currency : undefined
    transactions.push(currency && currency !== tx.currency ? { ...tx, currency } : tx)
  }
  return transactions.length === set.transactions.length && transactions.every((tx, i) => tx === set.transactions[i]) ? set : { ...set, transactions }
}

/** `YYYY-MM-DD` naming a day that exists: `2026-02-30` and `2026-13-01` do not. */
function isRealDate(iso: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && isoFromDay(dayNumber(iso)) === iso
}
