import { formatCount, plural, pluralNoun } from '../../format'
import type { MerchantStat, WrappedData } from '../../insights/types'
import { weekdayHabit } from '../top-merchant/copy'

/** The punch card: ten spots per row, five rows. */
export const SPOTS = 50
export const PER_ROW = 10
/** The name and the card end at x 86, clear of the `arc` livery beside them (y 12–53). */
export const NAME_TO = 86
/** The `+N` in the last spot is a sticker with half the kit's side padding, in em, so it fits the spot's column. */
export const MORE_PAD = 0.35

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

/** The weekday when it is a habit, the months when there is more than one to count: `Casi siempre un viernes, en 9 de 12 meses`. */
function when(data: WrappedData, merchant: MerchantStat): string | null {
  const { months } = data.coverage
  const active = months > 1 ? `en ${formatCount(merchant.monthsActive)} de ${plural(months, 'mes', 'meses')}` : null
  const habit = weekdayHabit(merchant)
  if (habit && active) return `${habit}, ${active}`
  return habit ?? (active ? `${active.charAt(0).toUpperCase()}${active.slice(1)}` : null)
}

/** The claim, then when, if there is a when: both lines stay clear of the share bar. */
export function lines(data: WrappedData, merchant: MerchantStat): string[] {
  const rest = when(data, merchant)
  return [merchant.online ? 'Es lo que más veces compraste.' : 'Es el lugar al que más fuiste.', ...(rest ? [`${rest}.`] : [])]
}

export function describe(data: WrappedData): string {
  const merchant = regular(data)
  if (!merchant) return ''
  const opening = merchant.online
    ? `Lo que más veces compraste fue ${merchant.name}: ${plural(merchant.count, 'vez', 'veces')}`
    : `Tu lugar de siempre fue ${merchant.name}: fuiste ${plural(merchant.count, 'vez', 'veces')}`
  const rest = when(data, merchant)
  return rest ? `${opening}. ${rest}.` : `${opening}.`
}
