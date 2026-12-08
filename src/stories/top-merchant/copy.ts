import { formatColones, formatCount, formatLongDate, formatMoneyValue, formatPercent, formatWeekday, plural } from '../../format'
import type { MerchantStat, WrappedData } from '../../insights/types'
import { dateRange } from '../kit'

export const RANK = 'N.º 1'
export const HINT = 'Tocá para darle vuelta'

/** The card's accessible name; its pressed state says whether the second face shows. */
export function flipLabel(merchant: MerchantStat): string {
  return `Más sobre ${merchant.name}`
}

/** The card, the line under it and the hint, in % of the frame: everything ends at x 86, clear of the `rail` livery. */
export const CARD = { x: 6, to: 86, y: 22, h: 38, lines: [64], hint: 72 } as const

export function teaser(data: WrappedData): string {
  const { merchants } = data.totals
  return merchants === 1
    ? 'Compraste en un solo comercio, así que aquí no hay misterio.'
    : `De los ${formatCount(merchants)} comercios donde compraste, uno se llevó la mayor tajada.`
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

/** What lands on the card's back before it turns: enough to guess the name from. */
export function clues(data: WrappedData, merchant: MerchantStat): string[] {
  const label = categoryLabel(data, merchant)
  return [plural(merchant.count, 'compra', 'compras'), `casi siempre un ${formatWeekday(merchant.favouriteWeekday)}`, ...(label ? [label] : [])]
}

/** The claim under the card. The weekday was a clue on the card's back and is not said again. */
export function lines(merchant: MerchantStat): [string] {
  return [`Fue donde más plata dejaste: el ${formatPercent(merchant.share)} de todo lo que gastaste.`]
}

/** The second face, as what each line says and its value. The first date is on the front's tag. */
export function details(data: WrappedData, merchant: MerchantStat): [label: string, value: string][] {
  return [
    ['Tu compra más grande', `${formatMoneyValue(merchant.biggest)} el ${formatLongDate(merchant.biggest.date)}`],
    ['Compraste ahí en', `${formatCount(merchant.monthsActive)} de ${plural(data.coverage.months, 'mes', 'meses')}`],
  ]
}

/** The second face read out, as sentences. */
export function detailsText(data: WrappedData, merchant: MerchantStat): string {
  const { biggest, monthsActive } = merchant
  return `Tu compra más grande fue de ${formatMoneyValue(biggest)}, el ${formatLongDate(biggest.date)}. Compraste ahí en ${formatCount(monthsActive)} de ${plural(data.coverage.months, 'mes', 'meses')}.`
}

export function describe(data: WrappedData): string {
  const merchant = topMerchant(data)
  if (!merchant) return ''
  return `Tu comercio número uno fue ${merchant.name}. Dejaste ahí ${formatColones(merchant.total.totalCrc)} en ${plural(merchant.count, 'compra', 'compras')}, el ${formatPercent(merchant.share)} de todo lo que gastaste. Casi siempre fue un ${formatWeekday(merchant.favouriteWeekday)}.`
}
