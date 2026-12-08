import type { StatementSet } from '../domain/types'
import type { Weekday } from './types'

const DAY_MS = 86_400_000

/** ISO `YYYY-MM-DD` → whole days since 1970-01-01. */
export function dayNumber(iso: string): number {
  return Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / DAY_MS
}

export function isoFromDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10)
}

/** 0 = Monday … 6 = Sunday. */
export function weekdayOf(iso: string): Weekday {
  return ((new Date(dayNumber(iso) * DAY_MS).getUTCDay() + 6) % 7) as Weekday
}

/** Every `YYYY-MM` from the month of `from` to the month of `to`, inclusive. */
export function monthRange(from: string, to: string): string[] {
  const months: string[] = []
  let year = Number(from.slice(0, 4))
  let month = Number(from.slice(5, 7))
  const last = to.slice(0, 7)
  for (;;) {
    const key = `${year}-${String(month).padStart(2, '0')}`
    months.push(key)
    if (key >= last) return months
    month += 1
    if (month > 12) {
      month = 1
      year += 1
    }
  }
}

/**
 * The calendar year with the most transactions (the later one on a tie), and
 * the set restricted to it. Every insight describes that one year; statements
 * and accounts stay as loaded.
 */
export function inDominantYear(set: StatementSet): { year: number; set: StatementSet } {
  const counts = new Map<number, number>()
  for (const tx of set.transactions) {
    const year = Number(tx.date.slice(0, 4))
    counts.set(year, (counts.get(year) ?? 0) + 1)
  }
  let year = Number(set.statements.map((s) => s.statementDate).sort().at(-1)?.slice(0, 4) ?? new Date().getUTCFullYear())
  let best = 0
  for (const [candidate, count] of counts) {
    if (count > best || (count === best && candidate > year)) {
      year = candidate
      best = count
    }
  }
  const prefix = `${year}-`
  return { year, set: { ...set, transactions: set.transactions.filter((tx) => tx.date.startsWith(prefix)) } }
}
