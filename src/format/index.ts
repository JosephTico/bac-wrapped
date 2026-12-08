/**
 * Costa Rican Spanish formatters. Everything goes through `Intl` with the
 * `es-CR` locale, so grouping and decimal marks are whatever es-CR prints
 * (`₡1 250 000`, `$1 234,56`, with non-breaking spaces).
 */

import type { Currency } from '../domain/types'
import type { Money, Weekday } from '../insights/types'

const LOCALE = 'es-CR'

const colones = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'CRC',
  maximumFractionDigits: 0,
})
const dollars = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'USD',
  currencyDisplay: 'narrowSymbol',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
const compactColones = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'CRC',
  notation: 'compact',
  maximumFractionDigits: 1,
})
const percent = new Intl.NumberFormat(LOCALE, { style: 'percent', maximumFractionDigits: 0 })
const count = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 })
// Dates are calendar dates without a time of day; UTC keeps them from shifting.
const longDate = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long', timeZone: 'UTC' })
const monthName = new Intl.DateTimeFormat(LOCALE, { month: 'long', timeZone: 'UTC' })
const weekdayName = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', timeZone: 'UTC' })

/** `₡1 250 000` (no decimals) or `$1 234,56`. */
export function formatMoney(amount: number, currency: Currency): string {
  return currency === 'CRC' ? colones.format(amount) : dollars.format(amount)
}

export function formatMoneyValue(money: Money): string {
  return formatMoney(money.amount, money.currency)
}

/** `₡1 250 000`. */
export function formatColones(amount: number): string {
  return colones.format(amount)
}

/** `₡1,3 M`, `₡25 K`. */
export function formatCompactColones(amount: number): string {
  return compactColones.format(amount)
}

function utcDate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(Date.UTC(year, (month || 1) - 1, day || 1))
}

/** ISO `YYYY-MM-DD` → `14 de noviembre`. */
export function formatLongDate(iso: string): string {
  return longDate.format(utcDate(iso))
}

/** `YYYY-MM`, `YYYY-MM-DD` or a month number 1–12 → `noviembre`. */
export function formatMonthName(month: string | number): string {
  return monthName.format(typeof month === 'number' ? new Date(Date.UTC(2001, month - 1, 1)) : utcDate(month))
}

/** 0 = Monday … 6 = Sunday → `lunes` … `domingo`. */
export function formatWeekday(weekday: Weekday): string {
  // 2001-01-01 was a Monday.
  return weekdayName.format(new Date(Date.UTC(2001, 0, 1 + weekday)))
}

/** Fraction 0–1 → `23 %` as es-CR prints it. */
export function formatPercent(fraction: number): string {
  return percent.format(fraction)
}

/** `12 345`. */
export function formatCount(value: number): string {
  return count.format(value)
}
