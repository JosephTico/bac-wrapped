import { formatColones, formatMoneyValue, formatPercent, plural } from '../../format'
import type { MerchantStat, WrappedData } from '../../insights/types'
import type { Tone } from '../kit'
import { weekdayHabit } from '../top-merchant/copy'

export const TEASER = 'Y estos son los que le siguen.'
export const HINT = 'Tocá uno para darle vuelta'

/** Board colours from the top row down. */
export const TONES = ['cream', 'fluor', 'mandarin', 'guava', 'sky'] as const satisfies readonly Tone[]

export const HEADING = 'DONDE MÁS GASTASTE'

/** Row geometry in cqb: the first row is taller, and each row overlaps the one above by `OVERLAP`. */
export const STACK_TOP = 21
const FIRST = 15
const REST = 11
const OVERLAP = 1

export function rowBox(index: number): { top: number; height: number } {
  return index === 0 ? { top: 0, height: FIRST } : { top: FIRST - OVERLAP + (index - 1) * (REST - OVERLAP), height: REST }
}

export function rows(data: WrappedData): MerchantStat[] {
  return data.merchants?.bySpend.slice(0, 5) ?? []
}

/** The row's accessible name; its pressed state says whether it is turned over. */
export function buttonLabel(merchant: MerchantStat, rank: number): string {
  return `${merchant.name}, puesto ${rank}`
}

/** The back of a row. The weekday is there only when it is a habit; the last entry is an amount. */
export function facts(merchant: MerchantStat): { count: string; share: string; weekday: string | null; biggest: [label: string, amount: string] } {
  return {
    count: plural(merchant.count, 'compra', 'compras'),
    share: `${formatPercent(merchant.share)} del total`,
    weekday: weekdayHabit(merchant),
    biggest: ['La más grande: ', formatMoneyValue(merchant.biggest)],
  }
}

export function factList(merchant: MerchantStat): string[] {
  const { count, share, weekday, biggest } = facts(merchant)
  return [count, share, ...(weekday ? [weekday] : []), biggest.join('')]
}

export function describe(data: WrappedData): string {
  const clauses = rows(data).map((merchant, index) => `${index + 1}, ${merchant.name}, ${formatColones(merchant.total.totalCrc)}.`)
  return `Los comercios donde más gastaste: ${clauses.join(' ')}`
}
