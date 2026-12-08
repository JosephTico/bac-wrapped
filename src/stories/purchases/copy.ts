import { formatCount, formatLongDate } from '../../format'
import type { WrappedData } from '../../insights/types'
import { dateRange } from '../kit'

export const TEASER = 'Tu tarjeta no se quedó quieta.'
export const CLAIM = ['VECES PASASTE', 'LA TARJETA']

export function tag(data: WrappedData): string {
  return dateRange(data.coverage.from, data.coverage.to)
}

/** The days-and-merchants line, then the one-day record when a day had two purchases or more. */
export function lines(data: WrappedData): string[] {
  const { totals } = data
  const days = `En ${formatCount(totals.activeDays)} días distintos y ${formatCount(totals.merchants)} comercios.`
  const record = totals.mostInADay
  if (!record || record.count < 2) return [days]
  return [days, `Tu récord: ${formatCount(record.count)} compras en un solo día, el ${formatLongDate(record.date)}.`]
}

export function describe(data: WrappedData): string {
  const { totals, coverage } = data
  const [days, record] = lines(data)
  const range = `entre el ${formatLongDate(coverage.from)} y el ${formatLongDate(coverage.to)}`
  const facts = days.charAt(0).toLowerCase() + days.slice(1)
  return [`Pasaste la tarjeta ${formatCount(totals.purchases)} veces ${range}, ${facts}`, record].filter(Boolean).join(' ')
}
