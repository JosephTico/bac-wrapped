import type { TextItem, TextLine } from './extract'

const MONTHS: Record<string, number> = {
  ENE: 1, FEB: 2, MAR: 3, ABR: 4, MAY: 5, JUN: 6, JUL: 7, AGO: 8, SEP: 9, SET: 9, OCT: 10, NOV: 11, DIC: 12,
}

/** `1,234.56`, `2358,016.46`, `.09`, `34,027.00-` (trailing minus is negative). */
const AMOUNT = /^-?[\d,]*\d?\.\d{2}-?$/

export function isAmount(text: string): boolean {
  return AMOUNT.test(text)
}

/** Parses a printed amount to integer cents so sums compare exactly. */
export function toCents(text: string): number {
  const negative = text.startsWith('-') || text.endsWith('-')
  const [whole, fraction] = text.replace(/[-,]/g, '').split('.')
  const cents = Number(whole || '0') * 100 + Number(fraction)
  return negative ? -cents : cents
}

export function fromCents(cents: number): number {
  return cents / 100
}

export function monthNumber(abbreviation: string): number | undefined {
  return MONTHS[abbreviation.toUpperCase()]
}

export function isoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** `13-NOV-26` → `2026-11-13`. */
export function parseDayMonthYear(text: string): string | undefined {
  const match = /^(\d{1,2})-([A-Z]{3})-(\d{2})$/.exec(text)
  const month = match && monthNumber(match[2])
  if (!match || !month) return undefined
  return isoDate(2000 + Number(match[3]), month, Number(match[1]))
}

/** Collapses inner whitespace and trims. */
export function clean(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

export function rightEdge(item: TextItem): number {
  return item.x + item.width
}

/** Index of the column whose right edge is closest; numbers are right-aligned. */
export function nearestColumn(item: TextItem, columns: number[]): number {
  const edge = rightEdge(item)
  let best = 0
  for (let index = 1; index < columns.length; index++) {
    if (Math.abs(columns[index] - edge) < Math.abs(columns[best] - edge)) best = index
  }
  return best
}

/** Right edges of the items printed exactly as `label`, left to right. */
export function columnEdges(line: TextLine, label: string): number[] {
  return line.items.filter((item) => item.text === label).map(rightEdge)
}

/** The item right after a `Label:` item, e.g. `Fecha de corte:` → `6-DIC-26`. */
export function valueAfter(line: TextLine, label: string): string | undefined {
  const index = line.items.findIndex((item) => item.text === label)
  return index === -1 ? undefined : line.items[index + 1]?.text
}

export function last4(text: string): string {
  return text.replace(/\D/g, '').slice(-4)
}
