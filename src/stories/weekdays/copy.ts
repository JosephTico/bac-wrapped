import { formatCount, formatPercent, formatWeekday } from '../../format'
import type { WeekdayInsight } from '../../insights/types'

export const TEASER = 'Tenés un día favorito para comprar.'
/** Under ten purchases a favourite day is one or two rows: the story is skipped. */
export const MIN_PURCHASES = 10
/** Under the day name: what the name is the answer to. */
export const CLAIM = 'el día que más comprás'
/** Monday first; `K` is how Costa Rican calendars print Tuesday. */
const LETTERS = ['L', 'K', 'M', 'J', 'V', 'S', 'D'] as const

/** Columns run y 34–60; a day without purchases still shows a stub. */
export const COLUMNS_TOP = 34
export const COLUMNS_HEIGHT = 26
const FLOOR = 3

export interface Column {
  letter: string
  count: string
  /** Block size in cqb. */
  height: number
  busiest: boolean
}

export function columns(weekdays: WeekdayInsight): Column[] {
  const most = Math.max(1, ...weekdays.list.map((day) => day.count))
  return weekdays.list.map((day) => ({
    letter: LETTERS[day.weekday],
    count: formatCount(day.count),
    height: Math.max(FLOOR, (day.count / most) * COLUMNS_HEIGHT),
    busiest: day.weekday === weekdays.busiest,
  }))
}

export function dayName(weekdays: WeekdayInsight): string {
  return formatWeekday(weekdays.busiest).toLocaleUpperCase('es')
}

export function weekendLine(weekdays: WeekdayInsight): string {
  return `Hiciste el ${formatPercent(weekdays.weekendShare)} de tus compras en fin de semana.`
}

export function describe(weekdays: WeekdayInsight): string {
  return `El día que más comprás es el ${formatWeekday(weekdays.busiest)}. ${weekendLine(weekdays)}`
}
