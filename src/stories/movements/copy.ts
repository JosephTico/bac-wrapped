import { formatCount, formatLongDate } from '../../format'
import type { WrappedData } from '../../insights/types'
import { dateRange } from '../kit'

export const TEASER = 'Tu plata no se quedó quieta.'
export const WORD = 'MOVIMIENTOS'

export function tag(data: WrappedData): string {
  return dateRange(data.coverage.from, data.coverage.to)
}

export function lines(data: WrappedData): [string, string] {
  return [`En ${formatCount(data.totals.activeDays)} días distintos.`, `${formatCount(data.totals.purchases)} fueron compras con tarjeta.`]
}

export function describe(data: WrappedData): string {
  const { totals, coverage } = data
  return `Tuviste ${formatCount(totals.movements)} movimientos entre el ${formatLongDate(coverage.from)} y el ${formatLongDate(coverage.to)}, en ${formatCount(totals.activeDays)} días distintos. ${formatCount(totals.purchases)} fueron compras con tarjeta.`
}
