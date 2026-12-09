import { formatColones, formatCount, formatMoneyValue, plural } from '../../format'
import type { SubscriptionsInsight } from '../../insights/types'
import { ALL_SHOWN, say, type Shown } from '../../share/shown'
import { devLongName } from '../kit/dev'

export const TEASER = 'Tus suscripciones se cobran solas.'
const MAX_ROWS = 6
/** A name this long is set a step smaller, so two fitted lines still fit a row. */
const LONG_NAME = 16

const list = new Intl.ListFormat('es', { type: 'conjunction' })

export interface Row {
  merchant: string
  size: 'title' | 'lead'
  /** The amount alone: a poster that hides amounts leaves it out; `PER_MONTH` follows it. */
  price: string
  months: string
}

/** The unit of every charge and of the figure. */
export const PER_MONTH = 'al mes'

export function rows(subscriptions: SubscriptionsInsight): Row[] {
  return subscriptions.list.slice(0, MAX_ROWS).map((entry, index) => {
    const merchant = devLongName(entry.merchant, index)
    return {
      merchant,
      size: merchant.length > LONG_NAME ? 'lead' : 'title',
      price: formatMoneyValue(entry.typical),
      months: plural(entry.months, 'mes', 'meses'),
    }
  })
}

export function more(subscriptions: SubscriptionsInsight): string | null {
  const extra = subscriptions.list.length - MAX_ROWS
  return extra > 0 ? `+${formatCount(extra)} más` : null
}

/** The total inside its sentence: a poster that hides amounts leaves the sentence out. It is what the statements show, a year or less. */
export function line(subscriptions: SubscriptionsInsight): [before: string, amount: string, after: string] {
  return ['Pagaste ', formatColones(subscriptions.total.totalCrc), ' en total.']
}

/**
 * Where things sit, in cqb. Rows start at y 14 and are 6.5 to 9 tall; the
 * figure follows them and the line follows the figure, both above the speed
 * livery (y 74–80).
 */
export function layout(subscriptions: SubscriptionsInsight): { top: number; row: number; more: number; figure: number; line: number } {
  const count = Math.min(MAX_ROWS, subscriptions.list.length)
  const top = 14
  const row = Math.min(9, Math.max(6.5, 39 / count))
  const bottom = top + count * row
  const figure = Math.max(48, bottom + (subscriptions.list.length > MAX_ROWS ? 5 : 6))
  return { top, row, more: bottom + 0.9, figure, line: figure + 9.5 }
}

export function describe(subscriptions: SubscriptionsInsight, shown: Shown = ALL_SHOWN): string {
  const names = list.format(subscriptions.list.slice(0, 3).map((entry) => entry.merchant))
  const sums = say` que suman ${shown.money(formatColones(subscriptions.monthlyCrc))} al mes y ${shown.money(formatColones(subscriptions.total.totalCrc))} en total` ?? ''
  return `Pagás ${plural(subscriptions.list.length, 'suscripción', 'suscripciones')}${sums}. Entre ellas están ${names}.`
}
