import { formatCount, formatLongDate, formatMoneyValue } from '../../format'
import type { ExtremesInsight } from '../../insights/types'

export const TEASER = 'Una compra pesó más que todas las demás.'
/** Above the placard: what the figure is. */
export const CLAIM = ['TU COMPRA', 'MÁS GRANDE'] as const

function days(count: number): string {
  return count === 1 ? '1 día' : `${formatCount(count)} días`
}

/** The merchant in capitals. A long name is set a step smaller, so it fits the board in two lines. */
export function merchant(extremes: ExtremesInsight): { text: string; size: 'headline' | 'title' } {
  const text = extremes.biggest.merchant.toLocaleUpperCase('es')
  return { text, size: text.length > 18 ? 'title' : 'headline' }
}

export function tag(extremes: ExtremesInsight): string {
  const { date, city } = extremes.biggest
  return city ? `${formatLongDate(date)} · ${city}` : formatLongDate(date)
}

/** The sentence around its amount, so the poster can mask the amount. */
export function smallest(extremes: ExtremesInsight): [before: string, amount: string, after: string] {
  return ['La más chiquita: ', formatMoneyValue(extremes.smallest.money), ` en ${extremes.smallest.merchant}.`]
}

export function lines(extremes: ExtremesInsight): [string, string] {
  return [`Tu racha: ${days(extremes.spendingStreak.days)} seguidos comprando.`, `Tu récord sin tocar la tarjeta: ${days(extremes.quietStreak.days)}.`]
}

export function describe(extremes: ExtremesInsight): string {
  const { biggest, spendingStreak, quietStreak } = extremes
  return `Tu compra más grande: ${formatMoneyValue(biggest.money)} en ${biggest.merchant}, el ${formatLongDate(biggest.date)}. ${smallest(extremes).join('')} Racha más larga comprando: ${days(spendingStreak.days)}. Sin comprar: ${days(quietStreak.days)}.`
}
