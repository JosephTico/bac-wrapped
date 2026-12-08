/**
 * Costa Rican Spanish formatters on `Intl`. Engines disagree on the
 * separators es-CR uses (WebKit prints `1.191`, Chromium `1 191`, some with
 * U+202F), so numbers are rebuilt from `formatToParts`: thousands grouped with
 * a no-break space (U+00A0, which the bundled fonts carry), a comma for
 * decimals. `₡1 250 000`, `$1 234,56`, `23%`, `₡2,9 M`.
 */

import type { Currency } from '../domain/types'
import type { Money, Weekday } from '../insights/types'

const LOCALE = 'es-CR'

const NBSP = '\u00a0'

/**
 * Joins `formatToParts` output with fixed separators, whatever the engine
 * printed: groups and spacing become U+00A0, the decimal mark a comma, the
 * minus an ASCII hyphen, and a percent sign sits right after the number.
 */
export function joinNumberParts(parts: readonly Intl.NumberFormatPart[]): string {
  let text = ''
  for (const part of parts) {
    switch (part.type) {
      case 'group':
        text += NBSP
        break
      case 'decimal':
        text += ','
        break
      case 'minusSign':
        text += '-'
        break
      case 'percentSign':
        // Stories set percentages in tight stickers: no space, whatever the engine put there.
        text = text.replace(/\s+$/u, '') + '%'
        break
      case 'literal':
        text += part.value.replace(/\s/gu, NBSP)
        break
      default:
        text += part.value
    }
  }
  return text
}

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
const oneDecimal = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 })
const percent = new Intl.NumberFormat(LOCALE, { style: 'percent', maximumFractionDigits: 0 })
const count = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 })
// Dates are calendar dates without a time of day; UTC keeps them from shifting.
const longDate = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long', timeZone: 'UTC' })
const monthName = new Intl.DateTimeFormat(LOCALE, { month: 'long', timeZone: 'UTC' })
const weekdayName = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', timeZone: 'UTC' })

/** `₡1 250 000` (no decimals) or `$1 234,56`. */
export function formatMoney(amount: number, currency: Currency): string {
  return joinNumberParts((currency === 'CRC' ? colones : dollars).formatToParts(amount))
}

export function formatMoneyValue(money: Money): string {
  return formatMoney(money.amount, money.currency)
}

/** `₡1 250 000`. */
export function formatColones(amount: number): string {
  return joinNumberParts(colones.formatToParts(amount))
}

/**
 * `₡2,9 M` from one million (one decimal, a `,0` dropped), `₡870 mil` from
 * one thousand, the plain amount below. Computed here so no engine's compact
 * notation leaks in.
 */
export function formatCompactColones(amount: number): string {
  const sign = amount < 0 ? '-' : ''
  const size = Math.abs(amount)
  const thousands = Math.round(size / 1_000)
  if (thousands >= 1_000) {
    return `${sign}₡${joinNumberParts(oneDecimal.formatToParts(Math.round(size / 100_000) / 10))}${NBSP}M`
  }
  if (size >= 1_000) return `${sign}₡${joinNumberParts(count.formatToParts(thousands))}${NBSP}mil`
  return `${sign}₡${joinNumberParts(count.formatToParts(size))}`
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

/** Fraction 0–1 → `23 %`. */
export function formatPercent(fraction: number): string {
  return joinNumberParts(percent.formatToParts(fraction))
}

/** `12 345`. */
export function formatCount(value: number): string {
  return joinNumberParts(count.formatToParts(value))
}

/** `12,5`: at most one decimal, separators as in every other number here. */
export function formatDecimal(value: number): string {
  return joinNumberParts(oneDecimal.formatToParts(value))
}

/** The noun that agrees with `count`: `one` for exactly 1, `many` otherwise (`0 compras`). For headings set apart from their figure. */
export function pluralNoun(count: number, one: string, many: string): string {
  return count === 1 ? one : many
}

/** The count with its noun: `1 compra`, `1 308 compras`. */
export function plural(count: number, one: string, many: string): string {
  return `${formatCount(count)} ${pluralNoun(count, one, many)}`
}
