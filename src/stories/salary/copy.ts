import { formatColones, formatDecimal, formatMoney, formatMoneyValue, formatMonthName, formatPercent, plural, pluralNoun } from '../../format'
import type { Money, SalaryInsight, WrappedData } from '../../insights/types'
import { ALL_SHOWN, say, sentences, type Shown } from '../../share/shown'
import { rollDuration } from '../kit'

export const TEASER = 'Hablemos de tus días de pago.'
/** A bar at least this long, in cqi, carries its amount inside its end; a shorter one has it after it. */
export const AMOUNT_INSIDE = 30

/** Content stops at x 86: the rail livery runs along the end edge. */
export const END = 86
/** The longer bar spans the content width, in cqi; the other is in proportion to it and never a stub. */
const BAR_FULL = 80
const BAR_MIN = 8

/** The words beside the figure: `DÍAS` / `DE PAGO`. */
export function words(salary: SalaryInsight): [string, string] {
  return [pluralNoun(salary.paydays, 'DÍA', 'DÍAS'), 'DE PAGO']
}

export function tag(salary: SalaryInsight): string {
  return `${formatColones(salary.total.totalCrc)} en total`
}

export interface SalaryRow {
  id: 'typical' | 'raise' | 'aguinaldo' | 'fcl'
  sticker: string
  phrase: string
  /** The row's sticker is an amount that counts up when it arrives. */
  money?: Money
  /** The row is an amount of money: the poster leaves it out unless amounts are shown. */
  amount: boolean
}

/** The rows that have a value, in the storyboard's order. */
export function rows(salary: SalaryInsight): SalaryRow[] {
  const { typical, raise, aguinaldo, fcl } = salary
  const list: SalaryRow[] = [{ id: 'typical', sticker: formatMoneyValue(typical), phrase: 'en un pago normal', money: typical, amount: true }]
  if (raise) list.push({ id: 'raise', sticker: `+${formatPercent(raise.change)}`, phrase: `por pago desde ${formatMonthName(raise.month)}`, amount: false })
  if (aguinaldo) list.push({ id: 'aguinaldo', sticker: formatMoneyValue(aguinaldo), phrase: 'de aguinaldo', amount: true })
  if (fcl) list.push({ id: 'fcl', sticker: formatMoneyValue(fcl), phrase: 'del FCL', amount: true })
  return list
}

/** Formats a running count of a row's amount in its own currency. */
export function countFormat(money: Money): (value: number) => string {
  return (value) => formatMoney(value, money.currency)
}

/** The heading of the comparison and what each bar is. */
export const SPEND_HEADING = 'Lo que gastás por día con tarjeta'
export const SPEND_LABELS = { rest: 'Un día normal', payday: 'El día de pago y los dos siguientes' } as const

export interface SpendBar {
  /** Length in cqi: the longer bar is the full track, the other in proportion. */
  length: number
  /** Mean card spend of one such day, formatted. */
  amount: string
}

export interface PaydayComparison {
  /** What a payday does to card spending; with `same` there is nothing to compare and no bars. */
  mode: 'more' | 'less' | 'same'
  /** The comparison in words. */
  sentence: string
  bars: { rest: SpendBar; payday: SpendBar } | null
}

/** Card spend on a payday and the two days after it against any other day. Null without card purchases. */
export function comparison(salary: SalaryInsight): PaydayComparison | null {
  const multiplier = salary.paydayMultiplier
  const spend = salary.paydaySpend
  if (multiplier === null || !spend) return null
  if (multiplier > 0.87 && multiplier < 1.15) return { mode: 'same', sentence: 'Cuando te pagan gastás lo mismo que cualquier otro día.', bars: null }
  const most = Math.max(spend.paydayCrc, spend.otherCrc, 1)
  const bar = (crc: number): SpendBar => ({ length: Math.max(BAR_MIN, (BAR_FULL * crc) / most), amount: formatColones(crc) })
  return {
    mode: multiplier >= 1.15 ? 'more' : 'less',
    sentence: multiplier >= 1.15 ? `Cuando te pagan gastás ${formatDecimal(multiplier)} veces lo de un día normal.` : 'Cuando te pagan gastás menos que un día normal.',
    bars: { rest: bar(spend.otherCrc), payday: bar(spend.paydayCrc) },
  }
}

/** The cells start spinning once the question (`DÍAS DE PAGO`) is on screen. */
export const ROLL_AT = 3.3
/** The first row's amount counts for this long. */
export const ROW_COUNT = 1.2

/** When each beat falls, from the number of digits and rows and what the payday comparison shows. */
export function timing(salary: SalaryInsight) {
  const payday = comparison(salary)
  const rowCount = rows(salary).length
  const landed = ROLL_AT + rollDuration(String(salary.paydays).length)
  const firstRow = landed + 1.2
  // The other rows follow the first one's count, half a second apart.
  const rowAt = (index: number) => (index === 0 ? firstRow : firstRow + ROW_COUNT + 0.4 + (index - 1) * 0.5)
  const rowsDone = rowCount > 1 ? rowAt(rowCount - 1) : firstRow + ROW_COUNT
  const barsAt = rowsDone + 0.8
  const level = barsAt + 1.2
  // Past level, a payday bar that outruns the other: 1.3 s of run, 0.45 s of crawl and 0.45 s hanging just short.
  const barLanded = payday?.mode === 'more' ? level + 2.2 : level
  // With bars the sentence follows the landing; without them it follows the rows, or there is none.
  const sentenceAt = payday?.bars ? barLanded + 0.7 : rowsDone + 0.6
  const settle = payday ? sentenceAt + 0.6 : rowsDone + 0.6
  return { landed, rowAt, barsAt, level, barLanded, sentenceAt, settle }
}

/** 3.8 s after it settles: 19 s with every row and the bars, about 14 s without the bars. */
export function duration(data: WrappedData): number {
  return data.salary ? timing(data.salary).settle + 3.8 : 19
}

export function describe(data: WrappedData, shown: Shown = ALL_SHOWN): string {
  const { salary } = data
  if (!salary) return ''
  const payday = comparison(salary)
  // Where sums are hidden the sentences about one are left out, as the poster leaves out their rows.
  return sentences(
    `Tuviste ${plural(salary.paydays, 'día de pago', 'días de pago')}.`,
    say`En un pago normal te llegan ${shown.money(formatMoneyValue(salary.typical))}.`,
    salary.raise && `Desde ${formatMonthName(salary.raise.month)} te llega ${formatPercent(salary.raise.change)} más.`,
    salary.aguinaldo && say`Te llegaron ${shown.money(formatMoneyValue(salary.aguinaldo))} de aguinaldo.`,
    salary.fcl && say`Y ${shown.money(formatMoneyValue(salary.fcl))} del FCL.`,
    payday?.bars && say`Un día normal gastás ${shown.money(payday.bars.rest.amount)} con tarjeta; el día de pago y los dos siguientes, ${shown.money(payday.bars.payday.amount)}.`,
    payday?.sentence,
  )
}
