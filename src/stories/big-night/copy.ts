import { formatColones, formatCount, formatLongDate, formatWeekday } from '../../format'
import { weekdayOf } from '../../insights/dates'
import type { BigNightInsight } from '../../insights/types'

export const TEASER = 'Hubo una noche que se salió de ruta.'
export const CLAIM = ['TU SALIDA', 'MÁS CARA', 'DEL AÑO'] as const
/** With fewer outings than this, "the most expensive of the year" says nothing: the story is skipped. */
export const MIN_OUTINGS = 3
/** The most rows the route shows; with more stops the last row sums the rest. */
const MAX_ROWS = 5

/** Where each part sits, in % of the frame. Above y 53 everything ends at x 86, clear of the `arc` livery. */
export const LAYOUT = {
  claim: { y: 13, h: 17, to: 86 },
  figure: { y: 32, h: 10, to: 86 },
  tag: { y: 43.5, to: 86 },
  basis: { y: 47, to: 86 },
  stops: { y: 54 },
  single: { y: 54, h: 16 },
  versus: { y: 74, h: 10 },
} as const

export interface Row {
  name: string
  crc: number
}

/** One row per stop in statement order; past five stops the fifth row is `+N más` with their sum. */
export function rows(night: BigNightInsight): Row[] {
  const { stops } = night
  if (stops.length <= MAX_ROWS) return stops
  const rest = stops.slice(MAX_ROWS - 1)
  return [...stops.slice(0, MAX_ROWS - 1), { name: `+${formatCount(rest.length)} más`, crc: rest.reduce((sum, stop) => sum + stop.crc, 0) }]
}

/** Row height in cqb: five rows are packed tighter. */
export function rowHeight(count: number): number {
  return count >= MAX_ROWS ? 3.6 : 4.5
}

/** The one stop of a night spent in a single place, as its own fitted block. */
export function single(night: BigNightInsight): string | null {
  return night.stops.length === 1 ? `EN ${night.stops[0].name.toLocaleUpperCase('es')}` : null
}

function day(night: BigNightInsight): string {
  return `${formatWeekday(weekdayOf(night.date))} ${formatLongDate(night.date)}`
}

/** The date, alone: a tag carries one fact and stays on one line. */
export function tag(night: BigNightInsight): string {
  return day(night)
}

/** What the night is the largest of, as a sentence of its own under the date. */
export function basis(night: BigNightInsight): string {
  return `La mayor de tus ${formatCount(night.outings)} salidas a comer o tomar.`
}

/** Seconds on screen: 12, plus 0.7 for each stop past the third. */
export function seconds(night: BigNightInsight): number {
  return 12 + 0.7 * Math.max(0, rows(night).length - 3)
}

const oneDecimal = new Intl.NumberFormat('es-CR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

function times(multiple: number): string {
  return multiple >= 10 ? formatCount(multiple) : oneDecimal.format(multiple)
}

/** The night against a usual outing: a `3,8×` sticker with its line, or one line when the night was close to usual. */
export function versus(night: BigNightInsight): { times: string | null; line: string } {
  return night.multiple >= 1.5
    ? { times: `${times(night.multiple)}×`, line: 'lo que te cuesta una salida normal' }
    : { times: null, line: 'Y aun así, cerca de una salida normal: lo tuyo es parejo.' }
}

/** When each beat lands, in seconds, for a route of `count` rows. */
export function beats(count: number) {
  const alone = count === 1
  // Each stop arrives 0.7 s after the one before; alone, the figure takes the whole run.
  const stops = Array.from({ length: count }, (_, index) => 3.4 + index * 0.7)
  const landed = alone ? 6.05 : stops[count - 1] + 1.65
  // Alone, the stop's name comes in after the landing and pushes the rest back.
  const after = landed + (alone ? 0.65 : 0)
  return { stops, landed, name: after, tag: after + 0.6, basis: after + 1, times: after + 1.4, line: after + 1.7, settle: after + 2.3 }
}

export function describe(night: BigNightInsight): string {
  const { stops } = night
  const places = stops.length === 1 ? `Todo en ${stops[0].name}.` : `Paradas: ${stops.map((stop) => `${stop.name}, ${formatColones(stop.crc)}`).join('; ')}.`
  const usual = night.multiple >= 1.5 ? ` Fue ${times(night.multiple)} veces lo que te cuesta una salida normal.` : ''
  return `Tu salida más cara del año fue el ${day(night)}: ${formatColones(night.spentCrc)}, la mayor de tus ${formatCount(night.outings)} salidas a comer o tomar. ${places}${usual}`
}
