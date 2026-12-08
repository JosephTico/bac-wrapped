import { formatColones, formatCount, formatLongDate } from '../../format'
import type { PeopleInsight, WrappedData } from '../../insights/types'
import { caps, splitLines } from '../persona/copy'

export const SENDERS_LINE = 'Nadie te mandó más plata que'
export const COLLECTION_WORDS = 'DÍA DE COBRO'
/** Memo stickers on the collection board, and where a long one is cut. */
export const MEMOS = 4
export const MEMO_LENGTH = 22

type Sender = PeopleInsight['senders'][number]
export type Collection = NonNullable<PeopleInsight['collection']>

export function teaser(people: PeopleInsight): string {
  return people.senders.length === 0 && people.collection ? 'Hubo un día en que todos te pagaron.' : 'Tu plata tiene nombres.'
}

/** Where the boards stand, in % of the frame, for the boards this data has. */
export function layout(people: PeopleInsight) {
  const senders = people.senders.length > 0
  const collection = people.collection !== null
  if (senders && collection) return { senders: { y: 14, h: 40, slot: 15, runners: 3 }, collection: { y: 57, h: 25, to: 82 } }
  if (senders) return { senders: { y: 18, h: 48, slot: 18, runners: 4 }, collection: null }
  return { senders: null, collection: { y: 24, h: 38, to: 94 } }
}

/** A sender's name as the board sets it: caps, two lines at most. */
export function nameLines(name: string): string[] {
  const text = caps(name)
  return splitLines(text, text.length > 12 ? 2 : 1)
}

export function transfers(sender: Sender): string {
  return sender.count === 1 ? 'en 1 transferencia' : `en ${formatCount(sender.count)} transferencias`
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

/** The date, and the claim: why this day is on the board. */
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

export function describe(data: WrappedData): string {
  const { people } = data
  if (!people) return ''
  const [top, ...others] = people.senders
  const parts: string[] = []
  if (top) {
    parts.push(`Quien más plata te mandó fue ${top.name}: ${formatColones(top.total.totalCrc)} ${transfers(top)}.`)
    const after = others.slice(0, 2).map((sender) => `${sender.name}, ${formatColones(sender.total.totalCrc)}`)
    if (after.length > 0) parts.push(`Después: ${after.join('; ')}.`)
  }
  const { collection } = people
  if (collection) parts.push(`El ${formatLongDate(collection.date)} te cayeron ${formatCount(collection.count)} SINPE por ${formatColones(collection.totalCrc)}.`)
  return parts.join(' ')
}
