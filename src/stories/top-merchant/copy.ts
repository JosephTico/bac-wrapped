import { formatColones, formatCount, formatLongDate, formatMoneyValue, formatPercent, formatWeekday } from '../../format'
import type { MerchantStat, WrappedData } from '../../insights/types'
import { dateRange } from '../kit'

export const RANK = 'N.º 1'
export const HINT = 'Tocá el rótulo'
export const FLIP_LABEL = 'Dar vuelta al rótulo'

/** The card, its lines and the hint, in % of the frame: everything ends at x 86, clear of the `rail` livery. */
export const CARD = { x: 6, to: 86, y: 22, h: 38, lines: [64, 72], hint: 78 } as const

export function teaser(data: WrappedData): string {
  return `Compraste en ${formatCount(data.totals.merchants)} comercios. Uno se llevó la mayor tajada.`
}

export function topMerchant(data: WrappedData): MerchantStat | null {
  return data.merchants?.bySpend[0] ?? null
}

/** `61 compras`, `1 compra`. */
export function purchases(count: number): string {
  return `${formatCount(count)} ${count === 1 ? 'compra' : 'compras'}`
}

export function name(merchant: MerchantStat): string {
  return merchant.name.toLocaleUpperCase('es')
}

/** The Spanish label of the merchant's category, for the sticker under its name. */
export function categoryLabel(data: WrappedData, merchant: MerchantStat): string | null {
  return data.categories?.find((category) => category.id === merchant.category)?.label ?? null
}

/** The tag under the figure: what it counts, then the dates it spans. Too long for one line of the card. */
export function tag(merchant: MerchantStat): [count: string, dates: string] {
  return [purchases(merchant.count), merchant.first === merchant.last ? formatLongDate(merchant.first) : dateRange(merchant.first, merchant.last)]
}

/** What lands on the card's back before it turns: enough to guess the name from. */
export function clues(data: WrappedData, merchant: MerchantStat): string[] {
  const label = categoryLabel(data, merchant)
  return [purchases(merchant.count), `casi siempre un ${formatWeekday(merchant.favouriteWeekday)}`, ...(label ? [label] : [])]
}

export function lines(merchant: MerchantStat): [string, string] {
  return [`Donde más plata dejaste: ${formatPercent(merchant.share)} de todo lo que gastaste.`, `Casi siempre un ${formatWeekday(merchant.favouriteWeekday)}.`]
}

/** The second face, as what each line says and its value. */
export function details(data: WrappedData, merchant: MerchantStat): [label: string, value: string][] {
  return [
    ['Primera vez', formatLongDate(merchant.first)],
    ['La más grande', `${formatMoneyValue(merchant.biggest)} el ${formatLongDate(merchant.biggest.date)}`],
    ['Presente en', `${formatCount(merchant.monthsActive)} de ${formatCount(data.coverage.months)} meses`],
  ]
}

export function describe(data: WrappedData): string {
  const merchant = topMerchant(data)
  if (!merchant) return ''
  const [, weekday] = lines(merchant)
  return `Tu comercio número uno fue ${merchant.name}: ${formatColones(merchant.total.totalCrc)} en ${purchases(merchant.count)}, ${formatPercent(merchant.share)} de todo lo que gastaste. ${weekday}`
}
