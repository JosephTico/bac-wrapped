import { formatColones, formatCount, formatMonthName } from '../../format'
import { CATEGORY_LABELS } from '../../insights/labels'
import type { WrappedData } from '../../insights/types'

export const HEADING = 'TU GASTO, MES A MES'
export const PEAK = 'pico'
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
  const count = formatCount(rows(data).length)
  return `${count} meses, ${count} versiones de vos.`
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
  /** The era is only the top merchant's name, which the open row already gives. */
  plain: boolean
  peak: boolean
  sticker: string | null
  amount: string
  count: string
  merchant: string | null
  category: string | null
}

export function rows(data: WrappedData): MonthRow[] {
  const months = data.months
  if (!months) return []
  const list = months.list.slice(-MAX_ROWS)
  const largest = Math.max(1, ...list.map((entry) => entry.spent.totalCrc))
  return list.map((entry) => {
    const hasPurchases = entry.count > 0
    const peak = hasPurchases && entry.month === months.peak
    const count = `${formatCount(entry.count)} compras`
    const era = hasPurchases ? (data.narrative?.eras[entry.month] ?? entry.topMerchant ?? count) : EMPTY
    const category = entry.topCategory
    return {
      month: entry.month,
      short: mon(entry.month),
      name: formatMonthName(entry.month),
      share: hasPurchases ? Math.max(0, entry.spent.totalCrc) / largest : 0,
      hasPurchases,
      era,
      plain: era === entry.topMerchant,
      peak,
      sticker: peak ? PEAK : hasPurchases && entry.month === months.quietest ? QUIETEST : null,
      amount: formatColones(entry.spent.totalCrc),
      count,
      merchant: entry.topMerchant ? `Sobre todo en ${entry.topMerchant}` : null,
      category: category ? (data.categories?.find((known) => known.id === category)?.label ?? CATEGORY_LABELS[category]) : null,
    }
  })
}

export function describe(data: WrappedData): string {
  const months = data.months
  if (!months) return ''
  const each = rows(data)
    .filter((row) => row.hasPurchases)
    .map((row) => `${row.name}: ${row.amount}, ${row.era}.`)
  return [`Tu año mes a mes. El pico fue ${formatMonthName(months.peak)} y el más tranquilo ${formatMonthName(months.quietest)}.`, ...each].join(' ')
}
