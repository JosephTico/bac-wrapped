import type { DateOrder } from '../../ai/table'
import { plain } from '../fees'
import { isoDate } from '../text'

/**
 * One cell as read from a list: text as printed (CSV, HTML, a text cell), a
 * number from a numeric spreadsheet cell (sign and decimals as stored), or a
 * spreadsheet date cell as ISO `YYYY-MM-DD` text.
 */
export type Cell = string | number

export function cellText(cell: Cell | undefined): string {
  return cell === undefined ? '' : typeof cell === 'number' ? String(cell) : cell
}

export function isBlank(cell: Cell | undefined): boolean {
  return cell === undefined || (typeof cell === 'string' && cell.trim() === '')
}

/** Spanish and English month names and abbreviations, by their first three letters (`SET` is September in Costa Rica). */
const MONTHS: Record<string, number> = {
  ENE: 1, JAN: 1, FEB: 2, MAR: 3, ABR: 4, APR: 4, MAY: 5, JUN: 6, JUL: 7, AGO: 8, AUG: 8, SEP: 9, SET: 9, OCT: 10, NOV: 11, DIC: 12, DEC: 12,
}

/** Day 1 of Excel's 1900 date system, as the serial numbers count it (its fictitious 29 February 1900 included). */
const EXCEL_EPOCH = Date.UTC(1899, 11, 30)
/** Serial numbers of 1 January 1990 and 31 December 2099: a numeric date cell outside them is not a statement date. */
const SERIAL_RANGE = [32874, 73050]

/**
 * A cell's date in the given order of day, month and year, as ISO text;
 * undefined when it is not a real calendar date in that order. A leading
 * four-digit year is read as year-month-day whatever the order, month names
 * (`15-ENE-2026`, `Jan 15, 2026`, `15 de enero de 2026`) need no order for
 * the month, and a time after the date is ignored. Two-digit years are 20xx.
 */
export function parseDate(cell: Cell | undefined, order: DateOrder): string | undefined {
  if (typeof cell === 'number') {
    if (cell < SERIAL_RANGE[0] || cell > SERIAL_RANGE[1]) return undefined
    return new Date(EXCEL_EPOCH + Math.floor(cell) * 86_400_000).toISOString().slice(0, 10)
  }
  const text = plain(cell ?? '')
    .replace(/\b(?:DE|DEL)\b/g, ' ')
    .replace(/(?:T|\s+)\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?\s*(?:[AP]\.?M\.?)?\s*$/, '')
    .trim()
  if (!text) return undefined

  const iso = /^(\d{4})[-/. ](\d{1,2})[-/. ](\d{1,2})$/.exec(text)
  if (iso) return calendarDate(+iso[1], +iso[2], +iso[3])

  const dayName = /^(\d{1,2})[-/.\s]+([A-Z]{3,})\.?[-/.,\s]+(\d{2}|\d{4})$/.exec(text)
  if (dayName) return calendarDate(+dayName[3], MONTHS[dayName[2].slice(0, 3)], +dayName[1])
  const nameDay = /^([A-Z]{3,})\.?[-/.\s]+(\d{1,2}),?[-/.,\s]+(\d{2}|\d{4})$/.exec(text)
  if (nameDay) return calendarDate(+nameDay[3], MONTHS[nameDay[1].slice(0, 3)], +nameDay[2])

  const numeric = /^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})$/.exec(text) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(text)
  const compactIso = /^(\d{4})(\d{2})(\d{2})$/.exec(text)
  if (compactIso && order === 'ymd') return calendarDate(+compactIso[1], +compactIso[2], +compactIso[3])
  if (!numeric) return undefined
  const [a, b, c] = [numeric[1], numeric[2], numeric[3]]
  if (order === 'ymd') return a.length <= 2 && c.length <= 2 ? calendarDate(+a, +b, +c) : undefined
  if (a.length > 2 || c.length === 3 || c.length === 1) return undefined
  return order === 'dmy' ? calendarDate(+c, +b, +a) : calendarDate(+c, +a, +b)
}

function calendarDate(rawYear: number, month: number | undefined, day: number): string | undefined {
  const year = rawYear < 100 ? 2000 + rawYear : rawYear
  if (!month || month > 12 || day < 1 || year < 1990 || year > 2099) return undefined
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCDate() === day ? isoDate(year, month, day) : undefined
}

/** True when the cell reads as a date in some order: used before the structure is known. */
export function looksLikeDate(cell: Cell | undefined): boolean {
  return typeof cell === 'string' && (parseDate(cell, 'dmy') ?? parseDate(cell, 'mdy') ?? parseDate(cell, 'ymd')) !== undefined
}

/** Currency marks an amount may carry, removed before reading its number. */
const CURRENCY_MARKS = /US\$|USD|CRC|COL\b|DOL\b|[₡$¢]/g
/** An amount's digits by its decimal mark: thousands groups of three, or none. */
const GROUPED = {
  '.': /^(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d+)?$/,
  ',': /^(?:\d{1,3}(?:\.\d{3})+|\d+)?(?:,\d+)?$/,
} as const

/**
 * A printed amount in integer cents, so sums compare exactly; undefined when
 * the cell is not an amount written with this decimal mark. A minus before or
 * after the number, or parentheses, make it negative; currency marks and
 * spaces are ignored. Thousands marks must group by three, so a structure
 * with the wrong decimal mark fails here instead of reading `1.234` as one.
 */
export function parseCents(cell: Cell | undefined, decimal: '.' | ','): number | undefined {
  if (typeof cell === 'number') return Number.isFinite(cell) ? Math.round(cell * 100) : undefined
  let text = (cell ?? '').toUpperCase().replace(CURRENCY_MARKS, '').replace(/[\s']/g, '').replace(/[−–]/g, '-')
  let negative = false
  if (/^\(.*\)$/.test(text)) {
    negative = true
    text = text.slice(1, -1)
  }
  if (/^[-+]/.test(text)) {
    negative = negative !== text.startsWith('-')
    text = text.slice(1)
  }
  if (text.endsWith('-')) {
    negative = !negative
    text = text.slice(0, -1)
  }
  const thousands = decimal === '.' ? ',' : '.'
  if (!/\d/.test(text) || !GROUPED[decimal].test(text)) return undefined
  const [whole, fraction = ''] = text.replaceAll(thousands, '').split(decimal)
  const cents = Number(whole || '0') * 100 + Math.round(Number(`0.${fraction || '0'}`) * 100)
  return negative ? -cents : cents
}

/** A number in a cell with either decimal mark, a currency mark or a sign allowed: used before the structure is known. */
export function looksLikeAmount(cell: Cell | undefined): boolean {
  if (typeof cell === 'number') return true
  return typeof cell === 'string' && /\d/.test(cell) && !looksLikeDate(cell) && (parseCents(cell, '.') !== undefined || parseCents(cell, ',') !== undefined)
}
