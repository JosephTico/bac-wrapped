import { formatColones, formatCount, formatLongDate, formatWeekday } from '../../format'
import { weekdayOf } from '../../insights/dates'
import type { BigNightInsight } from '../../insights/types'

export const TEASER = 'Hubo una noche que se salió de ruta.'

/** The most stops the route line shows; with more places the last one counts the rest. */
const MAX_STOPS = 5

/**
 * The route, in cqb. The storyboard runs it to y 74 with the sticker at y 78;
 * both sit higher or lower here so no name or amount lies on the `speed` bands
 * (y 74–80).
 */
export const ROUTE = { top: 38, bottom: 68, sticker: 81 } as const

export function dateLines(night: BigNightInsight): [string, string] {
  return [formatWeekday(weekdayOf(night.date)).toLocaleUpperCase('es'), formatLongDate(night.date).toLocaleUpperCase('es')]
}

export function stops(night: BigNightInsight): string[] {
  const { places } = night
  if (places.length <= MAX_STOPS) return places
  return [...places.slice(0, MAX_STOPS - 1), `+${formatCount(places.length - (MAX_STOPS - 1))} más`]
}

/** Where stop `index` of `count` sits on the route, in cqb. */
export function stopY(index: number, count: number): number {
  return count < 2 ? ROUTE.top : ROUTE.top + ((ROUTE.bottom - ROUTE.top) * index) / (count - 1)
}

/**
 * Type sizes a stop's name may take, largest first. The storyboard sets the
 * names at title scale; with up to three stops the route has room for a
 * headline, and at title scale it read half empty.
 */
export function nameSizes(count: number): readonly ['headline' | 'title', 'title' | 'lead', 'lead' | 'body'] {
  return count <= 3 ? ['headline', 'title', 'lead'] : ['title', 'lead', 'body']
}

export function tag(night: BigNightInsight): string {
  return `en ${formatCount(night.places.length)} lugares`
}

export function describe(night: BigNightInsight): string {
  const places = new Intl.ListFormat('es', { type: 'conjunction' }).format(night.places)
  return `Tu noche más grande fue el ${formatWeekday(weekdayOf(night.date))} ${formatLongDate(night.date)}: ${formatColones(night.spentCrc)} entre ${places}.`
}
