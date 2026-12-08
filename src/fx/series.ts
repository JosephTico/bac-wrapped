/**
 * Daily BCCR reference rates (colones per US dollar, `venta`) and the static
 * per-year files in `public/fx/<year>.json` that carry them.
 * Shared by the browser, the Worker and `scripts/update-fx.ts`.
 */

/** One published rate as the source gives it. */
export interface DayRate {
  date: string
  rate: number
}

/** `public/fx/<year>.json`: `venta[i]` is the rate of `start` + i days, with no gaps. */
export interface FxYearFile {
  year: number
  start: string
  source: string
  downloaded: string
  venta: number[]
}

/** The first year shipped in `public/fx/`. */
export const FIRST_FX_YEAR = 2015

/** The most days `/api/fx` answers in one call. */
export const FX_API_MAX_DAYS = 400

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const DAY_MS = 86_400_000
/** Costa Rica has no daylight saving time. */
const COSTA_RICA_OFFSET_MS = -6 * 60 * 60 * 1000

export function isIsoDate(value: string): boolean {
  const match = ISO_DATE.exec(value)
  if (!match) return false
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  return date.toISOString().slice(0, 10) === value
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS)
}

/** Today's date in Costa Rica, where BCCR publishes. */
export function costaRicaToday(now: Date = new Date()): string {
  return new Date(now.getTime() + COSTA_RICA_OFFSET_MS).toISOString().slice(0, 10)
}

/**
 * One rate per consecutive day from `from` to `to` (inclusive), carrying the previous
 * rate into any day the source skips. Days before the first point and after the last
 * one are left out.
 */
export function fillDays(points: readonly DayRate[], from: string, to: string): Record<string, number> {
  const sorted = [...points].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  const result: Record<string, number> = {}
  if (sorted.length === 0) return result
  const last = sorted[sorted.length - 1].date
  const end = last < to ? last : to
  let index = 0
  let current: number | null = null
  for (let day = from; day <= end; day = addDays(day, 1)) {
    while (index < sorted.length && sorted[index].date <= day) current = sorted[index++].rate
    if (current !== null) result[day] = current
  }
  return result
}

/** Builds a year's file from source points (which may start before the year, to carry into 1 January). */
export function buildYearFile(year: number, points: readonly DayRate[], source: string, downloaded: string): FxYearFile | null {
  const days = fillDays(points, `${year}-01-01`, `${year}-12-31`)
  const dates = Object.keys(days)
  if (dates.length === 0) return null
  return { year, start: dates[0], source, downloaded, venta: dates.map((date) => days[date]) }
}

/** The last day a year's file covers. */
export function lastDay(file: FxYearFile): string {
  return addDays(file.start, file.venta.length - 1)
}

export function expandYearFile(file: FxYearFile): Record<string, number> {
  const result: Record<string, number> = {}
  file.venta.forEach((rate, index) => {
    result[addDays(file.start, index)] = rate
  })
  return result
}

/** Validates a fetched or read year file; anything malformed is null. */
export function parseYearFile(value: unknown): FxYearFile | null {
  if (typeof value !== 'object' || value === null) return null
  const file = value as Record<string, unknown>
  const { year, start, source, downloaded, venta } = file
  if (typeof year !== 'number' || !Number.isInteger(year)) return null
  if (typeof start !== 'string' || !isIsoDate(start) || !start.startsWith(`${year}-`)) return null
  if (typeof source !== 'string' || typeof downloaded !== 'string' || !isIsoDate(downloaded)) return null
  if (!Array.isArray(venta) || venta.length === 0 || !venta.every(isRate)) return null
  const parsed: FxYearFile = { year, start, source, downloaded, venta }
  if (!lastDay(parsed).startsWith(`${year}-`)) return null
  return parsed
}

export function isRate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}
