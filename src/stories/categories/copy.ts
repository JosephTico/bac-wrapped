import { formatColones, formatPercent } from '../../format'
import type { WrappedData } from '../../insights/types'
import type { Tone } from '../kit'
import { purchases } from '../top-merchant/copy'

export const TEASER = 'Esto el banco no te lo dice: en qué se te fue.'
export const OTHERS = 'OTROS'

/** The column runs y 16–84: 68cqb shared out by spend. */
export const COLUMN = { top: 16, height: 68, floor: 6 } as const
/** A board that is open, and the least the others keep while it is. */
export const OPEN = { height: 40, floor: 5.5 } as const
/** From this height a board has room for its detail line. */
export const DETAIL_FROM = 12
/** From this height a board carries its label at headline size. */
export const HEADLINE_FROM = 8.5

export interface Board {
  key: string
  /** In capitals, as the board letters it. */
  label: string
  /** As a sentence names it. */
  name: string
  share: number
  totalCrc: number
  count: number
  /** Null on `Otros`, which has no single merchant. */
  topMerchant: string | null
  tone: Tone
  /** The sticker's tone: the board's ink as ground. */
  sticker: Tone
}

const TONES: readonly [board: Tone, sticker: Tone][] = [
  ['ink', 'fluor'],
  ['cobalt', 'cream'],
  ['tomato', 'cream'],
  ['jade', 'cream'],
  ['guava', 'cream'],
]

/** The five biggest categories and, when there are more, the rest summed as `Otros`. */
export function boards(data: WrappedData): Board[] {
  const all = data.categories ?? []
  // The catch-all category never takes a named board: it belongs with the rest.
  const named = all.filter((category) => category.id !== 'other').slice(0, TONES.length)
  const rest = all.filter((category) => !named.includes(category))
  const list = named.map((category, index): Board => {
    const [tone, sticker] = TONES[index]
    return {
      key: category.id,
      label: category.label.toLocaleUpperCase('es'),
      name: category.label,
      share: category.share,
      totalCrc: category.total.totalCrc,
      count: category.count,
      topMerchant: category.topMerchant,
      tone,
      sticker,
    }
  })
  if (rest.length > 0) {
    list.push({
      key: 'rest',
      label: OTHERS,
      name: 'Otros',
      share: rest.reduce((sum, category) => sum + category.share, 0),
      totalCrc: rest.reduce((sum, category) => sum + category.total.totalCrc, 0),
      count: rest.reduce((sum, category) => sum + category.count, 0),
      topMerchant: null,
      tone: 'cream',
      sticker: 'ink',
    })
  }
  return list
}

/**
 * Shares `total` out in proportion to `weights`, none below `floor`: what the
 * floored entries gain is taken from the others in proportion.
 */
export function shareOut(weights: readonly number[], total: number, floor: number): number[] {
  const out = weights.map(() => floor)
  let open = weights.map((_, index) => index)
  let left = total
  for (;;) {
    const sum = open.reduce((acc, index) => acc + Math.max(0, weights[index]), 0)
    const low = open.filter((index) => sum <= 0 || (Math.max(0, weights[index]) / sum) * left < floor)
    if (low.length === 0 || low.length === open.length) {
      for (const index of open) out[index] = sum > 0 && low.length === 0 ? (Math.max(0, weights[index]) / sum) * left : left / open.length
      return out
    }
    left -= floor * low.length
    open = open.filter((index) => !low.includes(index))
  }
}

/** Board heights in cqb: at rest, or with the board at `open` expanded. */
export function heights(list: readonly Board[], open: number | null): number[] {
  const shares = list.map((board) => board.share)
  if (open === null || list.length < 2) return shareOut(shares, COLUMN.height, COLUMN.floor)
  const others = shareOut(
    shares.filter((_, index) => index !== open),
    COLUMN.height - OPEN.height,
    OPEN.floor,
  )
  return list.map((_, index) => (index === open ? OPEN.height : others[index < open ? index : index - 1]))
}

export function detail(board: Board): [amount: string, rest: string] {
  return [formatColones(board.totalCrc), board.topMerchant ? ` · sobre todo en ${board.topMerchant}` : '']
}

/** What an open board adds under its amount. */
export function more(board: Board): string[] {
  return board.topMerchant ? [purchases(board.count), `Sobre todo en ${board.topMerchant}`] : [purchases(board.count)]
}

export function describe(data: WrappedData): string {
  return `En qué se te fue: ${boards(data)
    .map((board) => `${board.name}, ${formatPercent(board.share)}`)
    .join('; ')}.`
}
