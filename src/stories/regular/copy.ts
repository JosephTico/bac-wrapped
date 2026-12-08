import { formatCount, formatWeekday } from '../../format'
import type { MerchantStat, WrappedData } from '../../insights/types'

/** The punch card: ten spots per row, five rows. */
export const SPOTS = 50
export const PER_ROW = 10
/** The name and the card end at x 86, clear of the `arc` livery beside them (y 12–53). */
export const NAME_TO = 86

export function regular(data: WrappedData): MerchantStat | null {
  return data.merchants?.byVisits[0] ?? null
}

export function teaser(data: WrappedData): string {
  const same = regular(data)?.key === data.merchants?.bySpend[0]?.key
  return same ? 'Tu parada más cara también es la más visitada.' : 'Hay un lugar donde ya te conocen.'
}

export function word(count: number): string {
  return count === 1 ? 'VISITA' : 'VISITAS'
}

/** How many spots are punched, and the `+N` that stands in the last one past fifty visits. */
export function punches(count: number): { punched: number; more: string | null } {
  return count > SPOTS ? { punched: SPOTS - 1, more: `+${formatCount(count - (SPOTS - 1))}` } : { punched: count, more: null }
}

/** The claim, then when: both lines stay clear of the share bar. */
export function lines(data: WrappedData, merchant: MerchantStat): [string, string] {
  return [
    'Ningún otro lugar te vio tantas veces.',
    `Casi siempre un ${formatWeekday(merchant.favouriteWeekday)}, en ${formatCount(merchant.monthsActive)} de ${formatCount(data.coverage.months)} meses.`,
  ]
}

export function describe(data: WrappedData): string {
  const merchant = regular(data)
  if (!merchant) return ''
  return `Tu lugar de siempre: ${merchant.name}, ${formatCount(merchant.count)} ${word(merchant.count).toLowerCase()}, casi siempre un ${formatWeekday(merchant.favouriteWeekday)}, en ${formatCount(merchant.monthsActive)} de ${formatCount(data.coverage.months)} meses.`
}
