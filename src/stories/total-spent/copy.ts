import { formatColones, formatCount } from '../../format'
import type { WrappedData } from '../../insights/types'

export const TEASER = 'Sumamos todo lo que pasó por tus tarjetas.'
/** One per milestone of the count: 10%, 35%, 70% and 100% of the total. */
export const REACTIONS = ['Suave', 'Diay', '¡Uy!', '¡Qué nivel!'] as const

export function unitLine(data: WrappedData): string {
  return `en ${formatCount(data.totals.purchases)} compras con tarjeta`
}

/** The colones part and, when there is one, the dollar part of the total. */
export function stickers(data: WrappedData): string[] {
  const { crc, usd } = data.totals.spent
  return usd > 0 ? [formatColones(crc), `$${formatCount(usd)}`] : [formatColones(crc)]
}

/** Each line as the amount and what follows it, so the poster can mask the amount. */
export function lines(data: WrappedData): [amount: string, rest: string][] {
  return [
    [formatColones(data.totals.spentPerDayCrc), ' por día.'],
    [formatColones(data.totals.averageTicketCrc), ' por compra, en promedio.'],
  ]
}

/** How dollars were turned into colones. Only said when there were dollars. */
export function note(data: WrappedData): string | null {
  if (data.totals.spent.usd <= 0) return null
  return data.fx === 'bccr' ? 'Dólares al tipo de cambio del BCCR de cada día.' : `Dólares a ₡${formatCount(data.crcPerUsd)}.`
}

export function describe(data: WrappedData): string {
  const { totals } = data
  return `Gastaste ${formatColones(totals.spent.totalCrc)} en ${formatCount(totals.purchases)} compras con tarjeta: ${formatColones(totals.spentPerDayCrc)} por día y ${formatColones(totals.averageTicketCrc)} por compra en promedio.`
}
