import { formatColones, formatCount, formatMonthName, formatPercent, plural, pluralNoun } from '../../format'
import type { WrappedData } from '../../insights/types'
import { ALL_SHOWN, say, type Shown } from '../../share/shown'
import { caps, persona, splitLines } from '../persona/copy'

export const HEADINGS = { merchants: 'Donde más gastaste', categories: 'En qué se te fue' } as const
export const BUTTONS = { share: 'Compartir', again: 'Ver de nuevo', startOver: 'Empezar de cero' } as const
export const FOOT = 'BAC Wrapped'

export function route(data: WrappedData): string {
  return `RESUMEN ${data.year}`
}

/** The persona title in caps: one line, or two when it is long. */
export function titleLines(data: WrappedData): string[] {
  const title = caps(persona(data).title)
  return splitLines(title, title.length > 14 ? 2 : 1)
}

export function merchants(data: WrappedData): string[] {
  return (data.merchants?.bySpend ?? []).slice(0, 3).map((merchant) => merchant.name)
}

/** The top categories with a name: `Otros` holds what no category claimed and says nothing, so it is left out, as in `categories`. */
export function categories(data: WrappedData): { label: string; share: string }[] {
  return (data.categories ?? [])
    .filter((category) => category.id !== 'other')
    .slice(0, 3)
    .map((category) => ({ label: category.label, share: formatPercent(category.share) }))
}

export interface Stat {
  id: 'spent' | 'purchases' | 'peak' | 'countries' | 'sinpe' | 'paydays'
  /** The figure as it rests. */
  figure: string
  unit: string
  /** Set on a figure that counts up: where it ends and how it is written on the way. */
  count?: { to: number; format(value: number): string }
  /** The figure is an amount: the poster masks it with `Ocultar montos`. */
  money?: boolean
}

/** Up to four stats; one whose section is missing is left out. The fourth is the first of countries, SINPE sent and paydays that has data. */
export function stats(data: WrappedData): Stat[] {
  const { totals, months, travel, sinpe, salary } = data
  const list: Stat[] = []
  const counted = (id: Stat['id'], value: number, one: string, many: string): Stat => ({ id, figure: formatCount(value), unit: pluralNoun(value, one, many), count: { to: value, format: formatCount } })
  if (totals.purchases > 0) {
    list.push({ id: 'spent', figure: formatColones(totals.spent.totalCrc), unit: 'con tarjeta', count: { to: totals.spent.totalCrc, format: formatColones }, money: true })
    list.push(counted('purchases', totals.purchases, 'compra', 'compras'))
  }
  if (months) list.push({ id: 'peak', figure: formatMonthName(months.peak), unit: 'mes de más gasto' })
  if (travel) list.push(counted('countries', travel.countries, 'país', 'países'))
  else if (sinpe) list.push(counted('sinpe', sinpe.sent.count, 'SINPE enviado', 'SINPE enviados'))
  else if (salary) list.push(counted('paydays', salary.paydays, 'día de pago', 'días de pago'))
  return list
}

export function describe(data: WrappedData, shown: Shown = ALL_SHOWN): string {
  const { totals, months } = data
  const parts = [`Tu ${data.year} en resumen: ${persona(data).title}.`]
  // Where sums are hidden the ticket keeps the count of purchases.
  const purchases = plural(totals.purchases, 'compra', 'compras')
  if (totals.purchases > 0) parts.push(say`Gastaste ${shown.money(formatColones(totals.spent.totalCrc))} con tarjeta en ${purchases}.` ?? `Hiciste ${purchases} con tarjeta.`)
  const names = merchants(data)
  if (names.length > 0) parts.push(`Donde más gastaste: ${names.join(', ')}.`)
  const labels = categories(data).map((category) => category.label)
  if (labels.length > 0) parts.push(`En qué se te fue: ${labels.join(', ')}.`)
  if (months) parts.push(`Tu mes de más gasto fue ${formatMonthName(months.peak)}.`)
  return parts.join(' ')
}
