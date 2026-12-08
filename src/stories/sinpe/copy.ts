import { formatColones, formatCount, formatLongDate, formatPercent } from '../../format'
import type { SinpeInsight, WrappedData } from '../../insights/types'

export const TEASER = 'Tus SINPE hablan. Y dicen cosas.'
/** What both counters count, set under each figure. */
export const UNIT = 'SINPE'
/** Memos that pass through the story, and how many of those the poster keeps. */
export const STORY_MEMOS = 6
export const POSTER_MEMOS = 3
/** Everything stays inside x 6–86, clear of the rail livery. */
export const END = 86
/** The two counter boards on the storyboard grid. */
export const BOARDS = [
  { x: 6, to: 45 },
  { x: 47, to: 86 },
] as const

export type Memo = SinpeInsight['memos'][number]

export interface SinpeCounter {
  side: 'sent' | 'received'
  word: string
  count: number
  /** The amount under the board, formatted. */
  amount: string
}

export function counters(sinpe: SinpeInsight): [SinpeCounter, SinpeCounter] {
  return [
    { side: 'sent', word: 'MANDASTE', count: sinpe.sent.count, amount: formatColones(sinpe.sent.totalCrc) },
    { side: 'received', word: 'TE CAYERON', count: sinpe.received.count, amount: formatColones(sinpe.received.totalCrc) },
  ]
}

export function memoTag(memo: Memo): string {
  return `${formatLongDate(memo.date)} · ${memo.direction === 'out' ? 'enviado' : 'recibido'}`
}

/** The favourite line as the text before its amount, the amount and the rest, so the poster can mask the amount. */
export function favourite(sinpe: SinpeInsight): [before: string, amount: string, after: string] | null {
  const { favouriteAmount } = sinpe
  if (!favouriteAmount) return null
  return ['Tu monto de cajón: ', formatColones(favouriteAmount.amount), `, ${formatCount(favouriteAmount.count)} veces.`]
}

export function cash(sinpe: SinpeInsight): string {
  const times = sinpe.cashWithdrawals
  if (times === 0) return 'Ni un retiro de efectivo en todo el año.'
  if (times === 1) return 'Efectivo sacaste una sola vez en todo el año.'
  if (times <= 6) return `Efectivo sacaste ${formatCount(times)} veces en todo el año.`
  return `Y aun así fuiste ${formatCount(times)} veces por efectivo.`
}

export function blank(sinpe: SinpeInsight): string | null {
  return sinpe.blankShare >= 0.5 ? `${formatPercent(sinpe.blankShare)} los mandaste sin una palabra.` : null
}

export function describe(data: WrappedData): string {
  const { sinpe } = data
  if (!sinpe) return ''
  const { sent, received } = sinpe
  const parts = [
    `Mandaste ${formatCount(sent.count)} SINPE Móvil por ${formatColones(sent.totalCrc)} y recibiste ${formatCount(received.count)} por ${formatColones(received.totalCrc)}.`,
  ]
  const memos = sinpe.memos.slice(0, POSTER_MEMOS).map((memo) => `"${memo.detail}"`)
  if (memos.length > 0) parts.push(`Algunas descripciones: ${memos.join(', ')}.`)
  const line = favourite(sinpe)
  if (line) parts.push(line.join(''))
  parts.push(cash(sinpe))
  return parts.join(' ')
}
