import { formatLongDate, formatMoneyValue, plural } from '../../format'
import type { ExtremesInsight } from '../../insights/types'
import { ALL_SHOWN, say, sentences, type Shown } from '../../share/shown'
import { devLongName } from '../kit/dev'

export const TEASER = 'Y esta fue tu compra más grande.'
/** Above the placard: what the figure is. */
export const CLAIM = ['TU COMPRA', 'MÁS GRANDE'] as const
/** Characters of date plus city that one line of the placard holds at the note size. */
const ONE_LINE = 28

/** The merchant in capitals. A long name is set a step smaller, so it fits the board in two lines. */
export function merchant(extremes: ExtremesInsight): { text: string; size: 'headline' | 'title' } {
  const text = devLongName(extremes.biggest.merchant, 1).toLocaleUpperCase('es')
  return { text, size: text.length > 18 ? 'title' : 'headline' }
}

/**
 * The date and, when the merchant has one, the city: two facts, so two
 * tags. They share a line unless together they are too long for it. Decided
 * by length, not by measuring, so the story and its poster always agree.
 */
export function tags(extremes: ExtremesInsight): { date: string; city: string | null; stacked: boolean } {
  const date = formatLongDate(extremes.biggest.date)
  const city = extremes.biggest.city ?? null
  return { date, city, stacked: city !== null && date.length + city.length > ONE_LINE }
}

/** The sentence around its amount: a poster that hides amounts leaves the sentence out. */
export function smallest(extremes: ExtremesInsight): [before: string, amount: string, after: string] {
  return ['Tu compra más pequeña fue de ', formatMoneyValue(extremes.smallest.money), ` en ${extremes.smallest.merchant}.`]
}

/** The longest run of days with a purchase. Null under two days: one day is not a run. */
export function streak(extremes: ExtremesInsight): string | null {
  const { days } = extremes.spendingStreak
  return days < 2 ? null : `Llegaste a comprar ${plural(days, 'día', 'días')} seguidos.`
}

export function describe(extremes: ExtremesInsight, shown: Shown = ALL_SHOWN): string {
  const { biggest } = extremes
  const sum = say` de ${shown.money(formatMoneyValue(biggest.money))}` ?? ''
  const [before, least, after] = smallest(extremes)
  return sentences(`Tu compra más grande fue${sum} en ${biggest.merchant}, el ${formatLongDate(biggest.date)}.`, say`${before}${shown.money(least)}${after}`, streak(extremes))
}
