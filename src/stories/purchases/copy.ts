import { formatLongDate, plural, pluralNoun } from '../../format'
import type { WrappedData } from '../../insights/types'
import { dateRange } from '../kit'

export const TEASER = 'Alguien tenía que contar cada vez que pasaste la tarjeta.'

/** What the counter counts, under it: two fitted lines. */
export function claim(count: number): [string, string] {
  return [pluralNoun(count, 'VEZ PASASTE', 'VECES PASASTE'), 'LA TARJETA']
}

export function tag(data: WrappedData): string {
  return dateRange(data.coverage.from, data.coverage.to)
}

/** The days-and-merchants line, then the one-day record when a day had two purchases or more. */
export function lines(data: WrappedData): string[] {
  const { totals } = data
  const days = `Compraste en ${plural(totals.activeDays, 'día', 'días distintos')} y en ${plural(totals.merchants, 'comercio', 'comercios')}.`
  const record = totals.mostInADay
  if (!record || record.count < 2) return [days]
  return [days, `Tu récord fue de ${plural(record.count, 'compra', 'compras')} en un solo día, el ${formatLongDate(record.date)}.`]
}

export function describe(data: WrappedData): string {
  const { totals, coverage } = data
  const range = `entre el ${formatLongDate(coverage.from)} y el ${formatLongDate(coverage.to)}`
  return [`Pasaste la tarjeta ${plural(totals.purchases, 'vez', 'veces')} ${range}.`, ...lines(data)].join(' ')
}
