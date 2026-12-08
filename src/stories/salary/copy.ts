import { formatColones, formatCount, formatMoney, formatMoneyValue, formatMonthName, formatPercent } from '../../format'
import type { Money, SalaryInsight, WrappedData } from '../../insights/types'

export const TEASER = 'Hablemos del mejor día de la quincena.'
export const WORDS = ['DÍAS', 'DE PAGO'] as const
export const BAR_LABELS = { rest: 'El resto', payday: 'Días de pago' } as const

/** Content stops at x 86: the rail livery runs along the end edge. */
export const END = 86
/** The bars, in cqi: `El resto` is the unit, the payday bar is that times the multiplier, within limits. */
export const REST_BAR = 30
const BAR_LIMITS = [12, 80] as const

const oneDecimal = new Intl.NumberFormat('es-CR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

export function tag(salary: SalaryInsight): string {
  return `${formatColones(salary.total.totalCrc)} en total`
}

export interface SalaryRow {
  id: 'typical' | 'raise' | 'aguinaldo' | 'fcl'
  sticker: string
  phrase: string
  /** The row's sticker is an amount that counts up when it arrives. */
  money?: Money
  /** What the poster prints in place of the row when amounts are private; null leaves the row out. */
  discreet: string | null
}

/** The rows that have a value, in the storyboard's order. */
export function rows(salary: SalaryInsight): SalaryRow[] {
  const { typical, raise, aguinaldo, fcl } = salary
  const list: SalaryRow[] = [{ id: 'typical', sticker: formatMoneyValue(typical), phrase: 'lo normal de cada pago', money: typical, discreet: null }]
  if (raise) {
    const phrase = `desde ${formatMonthName(raise.month)}. Alguien negoció bien.`
    list.push({ id: 'raise', sticker: `+${formatPercent(raise.change)}`, phrase, discreet: phrase })
  }
  if (aguinaldo) list.push({ id: 'aguinaldo', sticker: formatMoneyValue(aguinaldo), phrase: 'de aguinaldo', discreet: 'Llegó el aguinaldo.' })
  if (fcl) list.push({ id: 'fcl', sticker: formatMoneyValue(fcl), phrase: 'del FCL', discreet: 'Y cayó el FCL.' })
  return list
}

/** Formats a running count of a row's amount in its own currency. */
export function countFormat(money: Money): (value: number) => string {
  return (value) => formatMoney(value, money.currency)
}

export interface PaydayBars {
  /** Length of the payday bar in cqi. */
  length: number
  sticker: string
  sentence: string
  /** At 1.2 or more the payday bar outruns the other and lands with the impact. */
  outruns: boolean
}

export function bars(salary: SalaryInsight): PaydayBars | null {
  const multiplier = salary.paydayMultiplier
  if (multiplier === null) return null
  const times = oneDecimal.format(multiplier)
  const sentence =
    multiplier >= 1.2
      ? `El día de pago y los dos siguientes gastás ${times} veces más que el resto.`
      : multiplier <= 0.85
        ? 'Ni el día de pago te acelera: esos días gastás menos.'
        : 'Cobrás y tu tarjeta sigue como si nada.'
  return {
    length: Math.min(BAR_LIMITS[1], Math.max(BAR_LIMITS[0], REST_BAR * multiplier)),
    sticker: `${times}×`,
    sentence,
    outruns: multiplier >= 1.2,
  }
}

export function describe(data: WrappedData): string {
  const { salary } = data
  if (!salary) return ''
  const parts = [`Tuviste ${formatCount(salary.paydays)} días de pago.`, `Lo normal de cada pago: ${formatMoneyValue(salary.typical)}.`]
  if (salary.raise) parts.push(`Desde ${formatMonthName(salary.raise.month)} te llega ${formatPercent(salary.raise.change)} más.`)
  if (salary.aguinaldo) parts.push(`Aguinaldo: ${formatMoneyValue(salary.aguinaldo)}.`)
  if (salary.fcl) parts.push(`FCL: ${formatMoneyValue(salary.fcl)}.`)
  const payday = bars(salary)
  if (payday) parts.push(payday.sentence)
  return parts.join(' ')
}
