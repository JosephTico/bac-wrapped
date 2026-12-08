import { formatColones, formatCount, formatPercent, plural } from '../../format'
import type { DeductionsInsight, WrappedData } from '../../insights/types'

export const TEASER = 'Antes de llegar a tu cuenta, tu salario ya venía mordido.'
export const SLIP_BEFORE = 'TU SALARIO'
export const SLIP_AFTER = ['LO QUE', 'TE LLEGÓ'] as const
export const UNSEEN_WORDS = 'QUE NUNCA VISTE'
/** The only place the estimate is stated. */
export const ESTIMATE = 'Estimado: un solo trabajo asalariado, sin créditos fiscales ni otros rebajos.'
const NO_RENTA = 'No te rebajaron renta.'

/** The slip on the storyboard grid, in % of the frame: its full height stands for the gross salary. */
export const SLIP = { x: 6, to: 58, y: 14, h: 38 } as const
/** Where the two cut boards rest, top to bottom. */
export const CUT_BOARDS = [
  { y: 14, h: 17 },
  { y: 33, h: 17 },
] as const
export const CUT_COLUMN = { x: 62, to: 94 } as const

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
  /** Printed under the amount: its share of the gross, or a remark when nothing was cut. */
  note: string
}

export function cuts(deductions: DeductionsInsight): [Cut, Cut] {
  const { grossCrc, cajaCrc, rentaCrc } = deductions
  const share = (amount: number) => (grossCrc > 0 ? amount / grossCrc : 0)
  return [
    { id: 'caja', word: 'CAJA', amount: cajaCrc, share: share(cajaCrc), note: formatPercent(share(cajaCrc)) },
    { id: 'renta', word: 'RENTA', amount: rentaCrc, share: share(rentaCrc), note: rentaCrc > 0 ? formatPercent(share(rentaCrc)) : NO_RENTA },
  ]
}

export function net(deductions: DeductionsInsight): number {
  return deductions.grossCrc - deductions.cajaCrc - deductions.rentaCrc
}

export function unseen(deductions: DeductionsInsight): number {
  return deductions.cajaCrc + deductions.rentaCrc
}

export function line(deductions: DeductionsInsight): string {
  return `De cada ₡100 que ganaste, ₡${formatCount(Math.round(deductions.share * 100))} no te llegaron.`
}

export function closing(deductions: DeductionsInsight): string {
  return `Y tu patrono puso ${formatColones(deductions.employerCrc)} más en cargas sociales. Tampoco los viste.`
}

/** The closing board as the poster prints it when amounts are private: the employer's part as a share. */
export function closingShare(deductions: DeductionsInsight): string {
  const share = deductions.grossCrc > 0 ? deductions.employerCrc / deductions.grossCrc : 0
  return `Y tu patrono puso otro ${formatPercent(share)} en cargas sociales. Tampoco lo viste.`
}

export function describe(data: WrappedData): string {
  const { deductions } = data
  if (!deductions) return ''
  return `Estimado, suponiendo un solo trabajo asalariado, sin créditos fiscales ni otros rebajos: en ${plural(deductions.months, 'mes', 'meses')}, ${formatColones(deductions.cajaCrc)} de tu salario se fueron a la Caja y ${formatColones(deductions.rentaCrc)} a renta antes de llegarte. Son ${formatColones(unseen(deductions))}, ${formatPercent(deductions.share)} de tu salario bruto. Tu patrono pagó además ${formatColones(deductions.employerCrc)} en cargas sociales.`
}
