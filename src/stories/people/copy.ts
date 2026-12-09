import { formatColones, formatCount, formatLongDate, plural } from '../../format'
import type { PeopleInsight, WrappedData } from '../../insights/types'
import { ALL_SHOWN, say, type Shown } from '../../share/shown'
import { devLongName } from '../kit/dev'
import { caps, splitLines } from '../persona/copy'

export const SENDERS_LINE = 'Nadie te mandó más plata que'
export const COLLECTION_WORDS = 'DÍA DE COBRO'
/** Memo chips on the collection card, at most; a chip is never cut. */
const MEMOS = 4

type Sender = PeopleInsight['senders'][number]
export type Collection = NonNullable<PeopleInsight['collection']>

export function teaser(people: PeopleInsight): string {
  return people.senders.length === 0 && people.collection ? 'Un día te cayeron un montón de SINPE.' : 'Alguien te mandó más plata que nadie.'
}

/**
 * Where the boards stand, in % of the frame, for the boards this data has.
 * The collection card is as tall as what it holds, up to `max`.
 */
export function layout(people: PeopleInsight) {
  const senders = people.senders.length > 0
  const collection = people.collection !== null
  if (senders && collection) return { senders: { y: 14, h: 40, runners: 3 }, collection: { y: 57, max: 29, to: 82 } }
  if (senders) return { senders: { y: 18, h: 48, runners: 4 }, collection: null }
  return { senders: null, collection: { y: 24, max: 38, to: 94 } }
}

/**
 * A sender's name as the board sets it: caps, two lines at most, a size
 * down when a line is long (two given names and two surnames).
 */
export function nameBlock(name: string): { lines: string[]; size: 'headline' | 'title' } {
  const text = caps(devLongName(name, name.length, 'person'))
  const lines = splitLines(text, text.length > 12 ? 2 : 1)
  return { lines, size: Math.max(...lines.map((line) => line.length)) > 16 ? 'title' : 'headline' }
}

export function transfers(sender: Sender): string {
  return `en ${plural(sender.count, 'transferencia', 'transferencias')}`
}

/** The senders after the first, with their rank. */
export function runners(people: PeopleInsight, limit: number): { rank: number; name: string; amount: string }[] {
  return people.senders.slice(1, 1 + limit).map((sender, index) => ({ rank: index + 2, name: sender.name, amount: formatColones(sender.total.totalCrc) }))
}

/**
 * The names that pass through the blind before the top sender lands: the
 * other senders, least money first, so the last two to pass are number 3 and
 * number 2. Empty with fewer than three senders: then there is no blind.
 */
export function blindNames(people: PeopleInsight): string[] {
  if (people.senders.length < 3) return []
  const others = people.senders.slice(1).reverse()
  // Enough passes for the run to slow down: the list goes round until it has six.
  const passes: Sender[] = []
  while (passes.length + others.length < 6) passes.push(...others)
  return [...passes, ...others].map((sender) => sender.name)
}

/** When each beat falls, for the boards this data has. */
export function timing(people: PeopleInsight) {
  const senders = people.senders.length > 0
  const blind = people.senders.length >= 3
  // Without a blind the name simply lands, and everything after comes 1.4 s earlier.
  const early = blind ? 0 : 1.4
  const name = 5.8 - early
  const amount = 6.4 - early
  const amountLanded = amount + 1.6
  const rows = 8.7 - early
  const board = senders ? 9.8 - early : 2.6
  const { collection } = people
  // Steps start 0.4 s apart and tighten to 0.12 s; the run lasts 2 s at most and the last step is held back.
  const steps = collection ? collection.count : 0
  const gaps = Array.from({ length: Math.max(0, steps - 1) }, (_, index) => Math.max(0.12, 0.4 * 0.8 ** index))
  const run = gaps.reduce((sum, gap) => sum + gap, 0)
  const squeeze = run > 2 ? 2 / run : 1
  const first = board + 0.6
  let time = first
  const stepAt = gaps.map((gap) => (time += gap * squeeze) - gap * squeeze)
  const landed = (steps > 1 ? time : first) + 0.5
  return { blind, name, amount, amountLanded, rows, board, stepAt, landed, settle: collection ? landed + 0.7 : rows + 0.7 }
}

/** A few seconds after the last landing: 17 s at most with both boards, 13 s with senders only, 10 s with the collection only. */
export function duration(data: WrappedData): number {
  const { people } = data
  if (!people) return 17
  return timing(people).settle + (people.senders.length > 0 && people.collection ? 3.4 : 3.6)
}

/** The date, alone: a tag carries one fact. */
export function collectionTag(collection: Collection): string {
  return formatLongDate(collection.date)
}

/** What that day was, as a sentence under the date. */
export const COLLECTION_BASIS = 'El día que más SINPE te cayeron.'

export function memos(collection: Collection): string[] {
  return collection.memos.slice(0, MEMOS)
}

export function sinpeCount(count: number): string {
  return `${formatCount(count)} SINPE`
}

export function describe(data: WrappedData, shown: Shown = ALL_SHOWN): string {
  const { people } = data
  if (!people) return ''
  const [top, ...others] = people.senders
  const sum = (crc: number) => shown.money(formatColones(crc))
  const parts: string[] = []
  if (top) {
    // A hidden name or sum is left out and the sentence stands on what is left; with both hidden it has nothing to say.
    const who = say` fue ${shown.name(top.name)}` ?? ''
    const total = sum(top.total.totalCrc)
    if (who || total !== null) parts.push(`Quien más plata te mandó${who}${say`: ${total} ` ?? ', '}${transfers(top)}.`)
    const after = others
      .slice(0, 2)
      .map((sender) => [shown.name(sender.name), sum(sender.total.totalCrc)].filter((part) => part !== null).join(', '))
      .filter((entry) => entry !== '')
    if (after.length > 0) parts.push(`Después: ${after.join('; ')}.`)
  }
  const { collection } = people
  if (collection) parts.push(`El ${formatLongDate(collection.date)} te cayeron ${formatCount(collection.count)} SINPE${say` por ${sum(collection.totalCrc)}` ?? ''}.`)
  return parts.join(' ')
}
