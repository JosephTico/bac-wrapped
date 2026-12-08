import { formatColones, formatMoneyValue, formatPercent, formatWeekday } from '../../format'
import type { MerchantStat, WrappedData } from '../../insights/types'
import type { Tone } from '../kit'
import { purchases } from '../top-merchant/copy'

export const TEASER = 'Tus paradas más caras del año.'
export const HINT = 'Tocá un rótulo para darle vuelta'

/** Board colours from the top row down. */
export const TONES = ['cream', 'fluor', 'mandarin', 'guava', 'sky'] as const satisfies readonly Tone[]

/**
 * Row geometry in cqb: the first row is taller, and each row overlaps the one
 * above by `OVERLAP`. The storyboard starts the stack at y 20; it starts
 * higher so the last row ends above the `speed` bands (y 74–80).
 */
export const STACK_TOP = 17.5
const FIRST = 16
const REST = 11
const OVERLAP = 1

export function rowBox(index: number): { top: number; height: number } {
  return index === 0 ? { top: 0, height: FIRST } : { top: FIRST - OVERLAP + (index - 1) * (REST - OVERLAP), height: REST }
}

export function rows(data: WrappedData): MerchantStat[] {
  return data.merchants?.bySpend.slice(0, 5) ?? []
}

export function buttonLabel(merchant: MerchantStat, rank: number): string {
  return `${merchant.name}, puesto ${rank}. Dar vuelta`
}

/** The back of a row. The last entry is an amount. */
export function facts(merchant: MerchantStat): { count: string; share: string; weekday: string; biggest: [label: string, amount: string] } {
  return {
    count: purchases(merchant.count),
    share: `${formatPercent(merchant.share)} del total`,
    weekday: `Tu día: ${formatWeekday(merchant.favouriteWeekday)}`,
    biggest: ['La más grande: ', formatMoneyValue(merchant.biggest)],
  }
}

export function factList(merchant: MerchantStat): string[] {
  const { count, share, weekday, biggest } = facts(merchant)
  return [count, share, weekday, biggest.join('')]
}

export function describe(data: WrappedData): string {
  const clauses = rows(data).map((merchant, index) => `${index + 1}, ${merchant.name}, ${formatColones(merchant.total.totalCrc)}.`)
  return `Tus comercios con más gasto: ${clauses.join(' ')}`
}
