import { formatColones, formatMoneyValue, formatMonthName, plural } from '../../format'
import type { WrappedData } from '../../insights/types'
import { ALL_SHOWN, say, type Shown } from '../../share/shown'
import type { RankRow } from '../kit'

export const HEADING = 'TU GASTO, MES A MES'
export const PEAK = 'más gasto'
export const QUIETEST = 'el más tranquilo'
export const EMPTY = 'sin compras'
/** With a longer coverage only the last twelve months show. */
const MAX_ROWS = 12

const shortMonth = new Intl.DateTimeFormat('es-CR', { month: 'short', timeZone: 'UTC' })

/** `2026-03` → `MAR`. */
function mon(month: string): string {
  const [year, index] = month.split('-').map(Number)
  return shortMonth
    .format(new Date(Date.UTC(year, index - 1, 1)))
    .replace('.', '')
    .slice(0, 3)
    .toLocaleUpperCase('es')
}

export function teaser(data: WrappedData): string {
  const months = rows(data).length
  return months === 1 ? 'Así te fue este mes.' : 'No todos los meses fueron iguales.'
}

export interface MonthRow {
  /** `YYYY-MM`. */
  month: string
  /** `MAR`. */
  short: string
  /** `marzo`. */
  name: string
  /** Spend as a fraction of the largest month, 0–1. */
  share: number
  hasPurchases: boolean
  /** The AI's nickname, else the month's top merchant; `sin compras` on an empty month. */
  era: string
  peak: boolean
  sticker: string | null
  amount: string
  count: string
  /** The month's biggest purchases, at most ten: day and short month, merchant, amount as charged. */
  purchases: RankRow[]
  /** The month as a sentence of the text alternative; null without purchases. */
  spoken: string | null
}

/** The rows of the list. `shown` only changes `spoken`: the description of a poster leaves the month's sum out where sums are hidden. */
export function rows(data: WrappedData, shown: Shown = ALL_SHOWN): MonthRow[] {
  const months = data.months
  if (!months) return []
  const list = months.list.slice(-MAX_ROWS)
  const largest = Math.max(1, ...list.map((entry) => entry.spent.totalCrc))
  // "Peak" and "quietest" compare months: with one month of purchases neither word is true.
  const compared = list.filter((entry) => entry.count > 0).length > 1
  return list.map((entry) => {
    const hasPurchases = entry.count > 0
    const peak = hasPurchases && entry.month === months.peak
    const count = plural(entry.count, 'compra', 'compras')
    const nickname = data.narrative?.eras[entry.month]
    const era = hasPurchases ? (nickname ?? entry.topMerchant ?? count) : EMPTY
    const name = formatMonthName(entry.month)
    const amount = formatColones(entry.spent.totalCrc)
    const sum = shown.money(amount)
    const spent = entry.topMerchant ? (say`En ${name} gastaste ${sum}, sobre todo en ${entry.topMerchant}.` ?? `En ${name} compraste sobre todo en ${entry.topMerchant}.`) : say`En ${name} gastaste ${sum}.`
    return {
      month: entry.month,
      short: mon(entry.month),
      name,
      share: hasPurchases ? Math.max(0, entry.spent.totalCrc) / largest : 0,
      hasPurchases,
      era,
      peak,
      sticker: !compared ? null : peak ? PEAK : hasPurchases && entry.month === months.quietest ? QUIETEST : null,
      amount,
      count,
      purchases: entry.purchases.map((purchase, index) => ({
        key: `${purchase.date}-${index}`,
        lead: `${Number(purchase.date.slice(8, 10))} ${mon(purchase.date.slice(0, 7)).toLocaleLowerCase('es')}`,
        name: purchase.name,
        amount: formatMoneyValue(purchase.amount),
      })),
      spoken: !hasPurchases ? null : nickname ? `${name.charAt(0).toLocaleUpperCase('es')}${name.slice(1)}, «${nickname}»${say`: ${sum}` ?? ''}.` : spent,
    }
  })
}

export function purchasesLabel(row: MonthRow): string {
  return `Tus compras más grandes de ${row.name}`
}

export function describe(data: WrappedData, shown: Shown = ALL_SHOWN): string {
  const months = data.months
  if (!months) return ''
  const list = rows(data, shown)
  const compared = list.some((row) => row.sticker !== null)
  const opening = compared ? `Este es tu gasto mes a mes. Gastaste más en ${formatMonthName(months.peak)} y menos en ${formatMonthName(months.quietest)}.` : 'Este es tu gasto del mes.'
  return [opening, ...list.flatMap((row) => row.spoken ?? [])].join(' ')
}
