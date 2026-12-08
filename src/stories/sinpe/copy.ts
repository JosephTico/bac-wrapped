import { formatColones, formatCount, formatLongDate, formatPercent, plural } from '../../format'
import type { SinpeInsight, WrappedData } from '../../insights/types'
import { rollDuration } from '../kit'

export const TEASER = 'SINPE va y SINPE viene: así quedó la cuenta.'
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

/** The most-sent amount as the text before it, the amount and the rest, so the poster can mask the amount. */
export function favourite(sinpe: SinpeInsight): [before: string, amount: string, after: string] | null {
  const { favouriteAmount } = sinpe
  if (!favouriteAmount) return null
  return ['El monto que más mandaste: ', formatColones(favouriteAmount.amount), `, ${plural(favouriteAmount.count, 'vez', 'veces')}.`]
}

export function cash(sinpe: SinpeInsight): string {
  const times = sinpe.cashWithdrawals
  if (times === 0) return 'No sacaste efectivo ni una vez.'
  if (times === 1) return 'Sacaste efectivo una sola vez.'
  return `Sacaste efectivo ${plural(times, 'vez', 'veces')}.`
}

export function blank(sinpe: SinpeInsight): string | null {
  return sinpe.blankShare >= 0.5 ? `Mandaste ${formatPercent(sinpe.blankShare)} de tus SINPE sin descripción.` : null
}

/** The lines under the memos, in order: favourite amount, cash, blank memos. */
export function closingLines(sinpe: SinpeInsight): string[] {
  return [favourite(sinpe)?.join(''), cash(sinpe), blank(sinpe)].filter((line): line is string => typeof line === 'string')
}

/** Both figures start rolling here; `TE CAYERON` lands a second after `MANDASTE`. */
export const ROLL_AT = 3.2
export const MEMO_EVERY = 0.9

/** When each beat falls, from the digits of the first counter and how many memos and lines there are. */
export function timing(sinpe: SinpeInsight) {
  const firstLanded = ROLL_AT + rollDuration(String(sinpe.sent.count).length)
  const landed = firstLanded + 1
  const memosAt = landed + 1.3
  const linesAt = memosAt + MEMO_EVERY * Math.min(sinpe.memos.length, STORY_MEMOS) + 0.2
  return { firstLanded, landed, memosAt, linesAt, settle: linesAt + 0.4 * closingLines(sinpe).length + 0.4 }
}

/** 19 s with a full set of memos; with fewer, 2.5 s after it settles. */
export function duration(data: WrappedData): number {
  const { sinpe } = data
  if (!sinpe) return 19
  const rest = timing(sinpe).settle + 2.5
  return sinpe.memos.length >= STORY_MEMOS ? Math.max(19, rest) : rest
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
