import { formatCount, formatWeekday, plural, pluralNoun } from '../../format'
import type { MerchantStat, WrappedData } from '../../insights/types'

/** The punch card: ten spots per row, five rows. */
export const SPOTS = 50
export const PER_ROW = 10
/** The name and the card end at x 86, clear of the `arc` livery beside them (y 12–53). */
export const NAME_TO = 86

/** Bought from once or twice is not a habit: below this the story has nothing true to say. */
const MIN_VISITS = 3

/**
 * The merchant bought from most often. It may be an app, a subscription or a
 * marketplace (`online`): then nothing here calls it a place or a visit.
 */
export function regular(data: WrappedData): MerchantStat | null {
  const top = data.merchants?.byVisits[0]
  return top && top.count >= MIN_VISITS ? top : null
}

export function teaser(data: WrappedData): string {
  const merchant = regular(data)
  if (merchant?.online) return 'Hay algo que comprás todo el tiempo.'
  return merchant?.key === data.merchants?.bySpend[0]?.key ? 'Tu número uno también es donde más vas.' : 'Hay un lugar al que siempre volvés.'
}

/** The word beside the figure: visits to a place, times for something bought online. */
export function word(merchant: MerchantStat): string {
  return merchant.online ? pluralNoun(merchant.count, 'VEZ', 'VECES') : pluralNoun(merchant.count, 'VISITA', 'VISITAS')
}

/** How many spots are punched, and the `+N` that stands in the last one past fifty visits. */
export function punches(count: number): { punched: number; more: string | null } {
  return count > SPOTS ? { punched: SPOTS - 1, more: `+${formatCount(count - (SPOTS - 1))}` } : { punched: count, more: null }
}

function when(data: WrappedData, merchant: MerchantStat): string {
  return `casi siempre fue un ${formatWeekday(merchant.favouriteWeekday)}, en ${formatCount(merchant.monthsActive)} de ${plural(data.coverage.months, 'mes', 'meses')}`
}

/** The claim, then when: both lines stay clear of the share bar. */
export function lines(data: WrappedData, merchant: MerchantStat): [string, string] {
  const rest = when(data, merchant)
  return [merchant.online ? 'Es lo que más veces compraste.' : 'Es el lugar al que más fuiste.', `${rest.charAt(0).toUpperCase()}${rest.slice(1)}.`]
}

export function describe(data: WrappedData): string {
  const merchant = regular(data)
  if (!merchant) return ''
  const opening = merchant.online
    ? `Lo que más veces compraste fue ${merchant.name}: ${plural(merchant.count, 'vez', 'veces')}`
    : `Tu lugar de siempre fue ${merchant.name}: fuiste ${plural(merchant.count, 'vez', 'veces')}`
  return `${opening}, ${when(data, merchant)}.`
}
