import { formatColones } from '../../format'
import type { BankCostsInsight, WrappedData } from '../../insights/types'

export const TEASER = 'El banco también cobró su pasaje.'
const EXTRA = 'Cero intereses de tarjeta. Bien jugado.'

/** Everything stops at x 86: the arc livery owns the end edge from y 12 to y 60. */
export const END = 86
/** Block size of a row, in % of the frame. */
export const ROW = 12

export interface CostRow {
  id: 'interest' | 'fees' | 'earned'
  label: string
  /** Colones-equivalent. */
  amount: number
  /** Whether the bank charged it or paid it. */
  kind: 'cost' | 'earned'
}

/** A row per amount that is not zero. */
export function rows(costs: BankCostsInsight): CostRow[] {
  const all: CostRow[] = [
    { id: 'interest', label: 'Intereses de tarjeta', amount: costs.interest.totalCrc, kind: 'cost' },
    { id: 'fees', label: 'Comisiones', amount: costs.fees.totalCrc, kind: 'cost' },
    { id: 'earned', label: 'Intereses que te pagó el banco', amount: costs.interestEarned.totalCrc, kind: 'earned' },
  ]
  return all.filter((row) => row.amount !== 0)
}

/**
 * Where each band starts, in % of the frame. Three rows fill y 20–56 as
 * storyboarded; with fewer, the group moves down half the freed space so it
 * stays centred and the verdict keeps its distance from the rows.
 */
export function layout(count: number): { rows: number; rule: number; verdict: number; extra: number } {
  const start = 20 + (3 - count) * (ROW / 2)
  const end = start + count * ROW
  return { rows: start, rule: end + 1, verdict: end + 4, extra: end + 24 }
}

/** What the bank paid minus what it charged, in colones. */
export function net(costs: BankCostsInsight): number {
  return costs.interestEarned.totalCrc - costs.interest.totalCrc - costs.fees.totalCrc
}

/** The verdict as the fitted block's lines: two of words, then the amount on its own. */
export function verdictLines(costs: BankCostsInsight): [first: string, second: string, amount: string] {
  const balance = net(costs)
  return balance >= 0 ? ['Con el banco', 'saliste ganando', formatColones(balance)] : ['Tener al banco', 'te costó', formatColones(-balance)]
}

export function extra(costs: BankCostsInsight): string | null {
  return costs.interest.totalCrc === 0 ? EXTRA : null
}

export function describe(data: WrappedData): string {
  const costs = data.bankCosts
  if (!costs) return ''
  const [first, second, amount] = verdictLines(costs)
  return `El banco te cobró ${formatColones(costs.interest.totalCrc)} en intereses y ${formatColones(costs.fees.totalCrc)} en comisiones, y te pagó ${formatColones(costs.interestEarned.totalCrc)}. ${first} ${second} ${amount}.`
}
