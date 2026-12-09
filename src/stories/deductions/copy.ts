import { formatColones, formatCount, formatPercent, joinNumberParts, plural } from '../../format'
import type { DeductionsInsight, WrappedData } from '../../insights/types'
import { ALL_SHOWN, say, type Shown } from '../../share/shown'

export const TEASER = 'Esto te rebajaron antes de pagarte.'
export const SLIP_BEFORE = 'TU SALARIO'
export const SLIP_AFTER = ['LO QUE', 'TE LLEGÓ'] as const
export const UNSEEN_WORDS = 'QUE NUNCA VISTE'
/** The only place the estimate is stated. */
export const ESTIMATE = 'Estimado: un solo trabajo asalariado, sin créditos fiscales ni otros rebajos.'
/** Under RENTA when the pay is below the exempt bracket. One tag per line: the board is 26cqi wide inside. */
const NO_RENTA = ['No te', 'rebajaron'] as const
/** Under RENTA's rate: the tax is tiered, so the figure is what it came to over the months, not a rate charged on the whole pay. */
const AVERAGE = 'en promedio'

const RATES = {
  /** The Caja's worker rate is a legal figure people know to two decimals: `10,83%`. */
  caja: new Intl.NumberFormat('es-CR', { style: 'percent', maximumFractionDigits: 2 }),
  renta: new Intl.NumberFormat('es-CR', { style: 'percent', maximumFractionDigits: 1 }),
}

/** A cut's share of the gross salary, with the decimals its kind is known by. */
function rate(kind: keyof typeof RATES, fraction: number): string {
  return joinNumberParts(RATES[kind].formatToParts(fraction))
}

export function slipTag(deductions: DeductionsInsight): string {
  return plural(deductions.months, 'mes', 'meses')
}

export interface Cut {
  id: 'caja' | 'renta'
  word: string
  /** Colones. */
  amount: number
  /** Fraction of the gross salary, 0–1: the true height of its strip on the slip. */
  share: number
  /** Printed under the amount, a tag per line: its share of the gross, or a remark when nothing was cut. */
  note: readonly string[]
}

export function cuts(deductions: DeductionsInsight): [Cut, Cut] {
  const { grossCrc, cajaCrc, rentaCrc } = deductions
  const share = (amount: number) => (grossCrc > 0 ? amount / grossCrc : 0)
  return [
    { id: 'caja', word: 'CAJA', amount: cajaCrc, share: share(cajaCrc), note: [rate('caja', share(cajaCrc))] },
    { id: 'renta', word: 'RENTA', amount: rentaCrc, share: share(rentaCrc), note: rentaCrc > 0 ? [rate('renta', share(rentaCrc)), AVERAGE] : NO_RENTA },
  ]
}

export function net(deductions: DeductionsInsight): number {
  return deductions.grossCrc - deductions.cajaCrc - deductions.rentaCrc
}

export function unseen(deductions: DeductionsInsight): number {
  return deductions.cajaCrc + deductions.rentaCrc
}

/**
 * A sentence in the two halves it may be set in: together on one line where
 * the frame has the room, else one over the other. The break is chosen here
 * so a line never ends on a preposition.
 */
export type Halves = readonly [head: string, tail: string]

/** How a sentence is set in `room`: `width` measures a line in the unit of `room`. */
export function setHalves([head, tail]: Halves, width: (text: string) => number, room: number): string[] {
  const whole = `${head} ${tail}`
  return width(whole) <= room ? [whole] : [head, tail]
}

export function line(deductions: DeductionsInsight): Halves {
  return [`No te llegaron ₡${formatCount(Math.round(deductions.share * 100))}`, 'de cada ₡100 que ganaste.']
}

export function closing(deductions: DeductionsInsight): Halves {
  return [`Tu patrono puso ${formatColones(deductions.employerCrc)} más`, 'en cargas sociales.']
}

/** The closing board as the poster prints it when amounts are private: the employer's part as a share. */
export function closingShare(deductions: DeductionsInsight): Halves {
  const share = deductions.grossCrc > 0 ? deductions.employerCrc / deductions.grossCrc : 0
  return [`Tu patrono puso otro ${formatPercent(share)}`, 'en cargas sociales.']
}

export function describe(data: WrappedData, shown: Shown = ALL_SHOWN): string {
  const { deductions } = data
  if (!deductions) return ''
  const opening = `Estimado, suponiendo un solo trabajo asalariado, sin créditos fiscales ni otros rebajos: en ${plural(deductions.months, 'mes', 'meses')},`
  const sum = (crc: number) => shown.money(formatColones(crc))
  const share = formatPercent(deductions.share)
  return (
    say`${opening} ${sum(deductions.cajaCrc)} de tu salario se fueron a la Caja y ${sum(deductions.rentaCrc)} a renta antes de llegarte. Son ${sum(unseen(deductions))}, ${share} de tu salario bruto. Tu patrono pagó además ${sum(deductions.employerCrc)} en cargas sociales.` ??
    // Where sums are hidden the poster gives shares: its figure and its closing board.
    `${opening} el ${share} de tu salario bruto se fue a la Caja y a renta antes de llegarte. ${closingShare(deductions).join(' ')}`
  )
}
