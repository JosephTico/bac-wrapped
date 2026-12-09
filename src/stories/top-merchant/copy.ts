import { formatColones, formatCount, formatLongDate, formatMoneyValue, formatPercent, formatWeekday, plural } from '../../format'
import type { MerchantStat, WrappedData } from '../../insights/types'
import { ALL_SHOWN, say, type Shown } from '../../share/shown'
import { dateRange } from '../kit'

export const RANK = 'N.º 1'

/**
 * Purchases a merchant needs before its most frequent weekday is said as a
 * habit. Under five, that weekday is one or two rows and "casi siempre" is a
 * coincidence.
 */
export const HABIT_FROM = 5

/** `Casi siempre un sábado`, or null when the merchant has too few purchases for a habit. */
export function weekdayHabit(merchant: MerchantStat): string | null {
  return merchant.count >= HABIT_FROM ? `Casi siempre un ${formatWeekday(merchant.favouriteWeekday)}` : null
}

/** The card's accessible name; its pressed state says whether the second face shows. */
export function flipLabel(merchant: MerchantStat): string {
  return `Más sobre ${merchant.name}`
}

/** The card and the line under it, in % of the frame: everything ends at x 86, clear of the `rail` livery. */
export const CARD = { x: 6, to: 86, y: 22, h: 38, lines: [64] } as const
/** The two tags at the card's foot: a step under note size so the longest date range fits, in cqi; their gap; their line height. */
export const TAGS = { size: 3.1, gap: 0.6, leading: 1.2 } as const

export function teaser(data: WrappedData): string {
  const { merchants } = data.totals
  return merchants === 1 ? 'Compraste en un solo comercio.' : 'Hay un comercio donde gastaste más.'
}

export function topMerchant(data: WrappedData): MerchantStat | null {
  return data.merchants?.bySpend[0] ?? null
}

export function name(merchant: MerchantStat): string {
  return merchant.name.toLocaleUpperCase('es')
}

/** The Spanish label of the merchant's category, for the sticker under its name. */
export function categoryLabel(data: WrappedData, merchant: MerchantStat): string | null {
  return data.categories?.find((category) => category.id === merchant.category)?.label ?? null
}

/** Under the figure: what it counts, then the dates it spans. Two facts, a tag each. */
export function tag(merchant: MerchantStat): [count: string, dates: string] {
  return [plural(merchant.count, 'compra', 'compras'), merchant.first === merchant.last ? formatLongDate(merchant.first) : dateRange(merchant.first, merchant.last)]
}

/** What lands on the card's back before it turns: the count, the weekday when it is a habit, the category. */
export function clues(data: WrappedData, merchant: MerchantStat): string[] {
  const habit = weekdayHabit(merchant)
  const label = categoryLabel(data, merchant)
  return [plural(merchant.count, 'compra', 'compras'), ...(habit ? [habit] : []), ...(label ? [label] : [])]
}

/** The claim under the card. The weekday was a clue on the card's back and is not said again. */
export function lines(merchant: MerchantStat): [string] {
  return [`Ahí dejaste el ${formatPercent(merchant.share)} de todo lo que gastaste.`]
}

/** `3 de 12 meses`, or null when the statements cover one month and there is nothing to compare. */
function monthsActive(data: WrappedData, merchant: MerchantStat): string | null {
  return data.coverage.months > 1 ? `${formatCount(merchant.monthsActive)} de ${plural(data.coverage.months, 'mes', 'meses')}` : null
}

/** The second face, as what each line says and its value. The first date is on the front's tag. */
export function details(data: WrappedData, merchant: MerchantStat): [label: string, value: string][] {
  const months = monthsActive(data, merchant)
  return [['Tu compra más grande', `${formatMoneyValue(merchant.biggest)} el ${formatLongDate(merchant.biggest.date)}`], ...(months ? [['Compraste ahí en', months] as [string, string]] : [])]
}

/** The second face read out, as sentences. */
export function detailsText(data: WrappedData, merchant: MerchantStat): string {
  const { biggest } = merchant
  const months = monthsActive(data, merchant)
  return `Tu compra más grande fue de ${formatMoneyValue(biggest)}, el ${formatLongDate(biggest.date)}.${months ? ` Compraste ahí en ${months}.` : ''}`
}

export function describe(data: WrappedData, shown: Shown = ALL_SHOWN): string {
  const merchant = topMerchant(data)
  if (!merchant) return ''
  const habit = weekdayHabit(merchant)
  const purchases = plural(merchant.count, 'compra', 'compras')
  const spent = say`Dejaste ahí ${shown.money(formatColones(merchant.total.totalCrc))} en ${purchases}` ?? `Hiciste ahí ${purchases}`
  return `Tu comercio número uno fue ${merchant.name}. ${spent}, el ${formatPercent(merchant.share)} de todo lo que gastaste.${habit ? ` ${habit}.` : ''}`
}
