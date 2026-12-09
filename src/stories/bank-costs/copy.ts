import { formatColones, pluralNoun } from '../../format'
import type { BankCostsInsight, WrappedData } from '../../insights/types'
import { ALL_SHOWN, say, sentences, type Shown } from '../../share/shown'

/**
 * The line that opens the story. The year may mix statements of several
 * banks, and the story also shows when nothing was charged and the accounts
 * only earned interest.
 */
export function teaser(costs: BankCostsInsight, banks: number): string {
  if (costs.interest.totalCrc + costs.fees.totalCrc > 0) return banks > 1 ? 'Los bancos también te cobraron.' : 'El banco también te cobró.'
  return banks > 1 ? 'Los bancos te pagaron intereses.' : 'El banco te pagó intereses.'
}

const EXTRA = 'No pagaste intereses de tarjeta.'

/** Everything stops at x 86: the arc livery owns the end edge from y 12 to y 60. */
export const END = 86
/** The most rows for fees: with more kinds than this, the last row sums the rest. */
const MAX_FEE_ROWS = 3

type FeeConcept = BankCostsInsight['feeLines'][number]['concept']

export interface CostRow {
  id: 'interest' | 'earned' | `fee-${FeeConcept}`
  /** Names what was counted, so nobody has to ask what a row includes. */
  label: string
  /** Colones-equivalent. */
  amount: number
  /** Whether the bank charged it or the accounts earned it. */
  kind: 'cost' | 'earned'
}

/** What a kind of fee is called, agreeing with how many times it was charged. `alone`: it is the only fee row. */
function feeLabel(concept: FeeConcept, count: number, alone: boolean): string {
  switch (concept) {
    case 'min-balance':
      return pluralNoun(count, 'Comisión por saldo mínimo', 'Comisiones por saldo mínimo')
    case 'annual-fee':
      return pluralNoun(count, 'Anualidad', 'Anualidades')
    case 'atm':
      return pluralNoun(count, 'Comisión de cajero', 'Comisiones de cajero')
    case 'other':
      return alone ? pluralNoun(count, 'Comisión', 'Comisiones') : pluralNoun(count, 'Otra comisión', 'Otras comisiones')
  }
}

/** One row per kind of fee, largest first; past three kinds, the named ones that fit and one row for everything else. */
function feeRows(costs: BankCostsInsight): CostRow[] {
  let lines = costs.feeLines.map((line) => ({ concept: line.concept, count: line.count, amount: line.total.totalCrc }))
  if (lines.length > MAX_FEE_ROWS) {
    const named = lines.filter((line) => line.concept !== 'other').slice(0, MAX_FEE_ROWS - 1)
    const rest = lines.filter((line) => !named.includes(line))
    lines = [...named, { concept: 'other', count: rest.reduce((sum, line) => sum + line.count, 0), amount: rest.reduce((sum, line) => sum + line.amount, 0) }]
  }
  return lines.map((line) => ({ id: `fee-${line.concept}`, label: feeLabel(line.concept, line.count, lines.length === 1), amount: line.amount, kind: 'cost' }))
}

/** Card interest, each kind of fee, and what the accounts earned: a row per amount that is not zero. */
export function rows(costs: BankCostsInsight): CostRow[] {
  const all: CostRow[] = [
    { id: 'interest', label: 'Intereses de tarjeta', amount: costs.interest.totalCrc, kind: 'cost' },
    ...feeRows(costs),
    { id: 'earned', label: 'Intereses que ganaste', amount: costs.interestEarned.totalCrc, kind: 'earned' },
  ]
  return all.filter((row) => row.amount !== 0)
}

/**
 * Where each band starts, in % of the frame. Up to three rows take 12 each
 * and fill y 20–56 as storyboarded; with fewer, the group moves down half
 * the freed space. Four or five rows share y 18–54 in smaller type
 * (`compact`), so the verdict keeps its place.
 */
export function layout(count: number): { row: number; compact: boolean; rows: number; rule: number; verdict: number; extra: number } {
  const compact = count > 3
  const row = compact ? 36 / count : 12
  const start = compact ? 18 : 20 + (3 - count) * 6
  const end = start + count * row
  return { row, compact, rows: start, rule: end + 1, verdict: end + 4, extra: end + 24 }
}

/** When each beat lands, in seconds: a row every 0.4 s, then the rule, the verdict's words and its amount. */
export function beats(count: number): { rule: number; words: number; amount: number; count: number; settle: number } {
  const rule = 2.6 + count * 0.4 + 0.6
  return { rule, words: rule + 0.4, amount: rule + 0.8, count: 1.3, settle: rule + 0.8 + 1.3 + 0.8 }
}

/** Seconds on screen: 10 with up to three rows, 0.4 more for each row past the third. */
export function seconds(costs: BankCostsInsight): number {
  return 10 + 0.4 * Math.max(0, rows(costs).length - 3)
}

/** What the accounts earned minus what the bank charged, in colones. */
export function net(costs: BankCostsInsight): number {
  return costs.interestEarned.totalCrc - costs.interest.totalCrc - costs.fees.totalCrc
}

/** The verdict as the fitted block's lines: two of words, then the amount on its own. `banks` is how many banks the year has. */
export function verdictLines(costs: BankCostsInsight, banks: number): [first: string, second: string, amount: string] {
  const balance = net(costs)
  if (balance >= 0) return [banks > 1 ? 'Con los bancos' : 'Con el banco', 'saliste ganando', formatColones(balance)]
  return banks > 1 ? ['Los bancos', 'te costaron', formatColones(-balance)] : ['El banco', 'te costó', formatColones(-balance)]
}

/** Said only with a credit card statement loaded: without one, nobody knows what interest the cards charged. */
export function extra(costs: BankCostsInsight, cards: number): string | null {
  return cards > 0 && costs.interest.totalCrc === 0 ? EXTRA : null
}

const list = new Intl.ListFormat('es-CR', { style: 'long', type: 'conjunction' })

export function describe(data: WrappedData, shown: Shown = ALL_SHOWN): string {
  const costs = data.bankCosts
  if (!costs) return ''
  // A cost is its sum and its label; where sums are hidden, its label alone.
  const charged = rows(costs)
    .filter((row) => row.kind === 'cost')
    .map((row) => {
      const label = `${row.label.charAt(0).toLocaleLowerCase('es-CR')}${row.label.slice(1)}`
      return say`${shown.money(formatColones(row.amount))} en ${label}` ?? label
    })
  const banks = data.banks.length
  const [first, second, amount] = verdictLines(costs, banks)
  return sentences(
    charged.length > 0 && `${banks > 1 ? 'Los bancos te cobraron' : 'El banco te cobró'} ${list.format(charged)}.`,
    extra(costs, data.coverage.cards),
    costs.interestEarned.totalCrc !== 0 && (say`Ganaste ${shown.money(formatColones(costs.interestEarned.totalCrc))} en intereses con tus cuentas.` ?? 'Ganaste intereses con tus cuentas.'),
    // As on the poster: without its sum the verdict stays only where its words are a whole sentence.
    say`${first} ${second} ${shown.money(amount)}.` ?? (net(costs) >= 0 ? `${first} ${second}.` : null),
  )
}
