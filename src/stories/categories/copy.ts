import { formatColones, formatPercent, plural } from '../../format'
import type { CategoryStat, RankedMerchant, WrappedData } from '../../insights/types'
import type { RankRow, Tone } from '../kit'

export const HEADING = 'EN QUÉ SE TE FUE'

export const TEASER = 'Así se repartió tu plata.'

/**
 * The column, in % of the frame: boards stack from `top` and take at most
 * `height` between them, which leaves room for the closing line above y 84.
 * `top` leaves a line of bare ground under the heading (which ends at y
 * 18.5) for the touch label, clear of both at any frame shape. A board is
 * `base` tall plus its share of what is spare, up to `cap`, so none is
 * mostly empty. From `big` a board letters its label at headline size. An
 * open board's panel may take the whole column.
 */
export const COLUMN = { top: 22.5, height: 57.5, to: 84, base: 5.6, cap: 11, big: 8.5 } as const

/** Board colours from the top down, each with the tone of its percentage sticker. */
const TONES: readonly [board: Tone, sticker: Tone][] = [
  ['ink', 'fluor'],
  ['cobalt', 'cream'],
  ['tomato', 'cream'],
  ['jade', 'cream'],
  ['guava', 'cream'],
  ['sky', 'ink'],
  ['cream', 'ink'],
]

export interface Board {
  key: string
  /** In capitals, as the board letters it. */
  label: string
  /** As a sentence names it. */
  name: string
  share: number
  totalCrc: number
  count: number
  topMerchant: string
  /** The category's merchants by spend, at most ten: what the board opens into. */
  merchants: readonly RankedMerchant[]
  tone: Tone
  /** The sticker's tone on that board. */
  sticker: Tone
}

/** The catch-all category never takes a board: it is counted with what is left. */
function named(data: WrappedData): CategoryStat[] {
  return (data.categories ?? []).filter((category) => category.id !== 'other').slice(0, TONES.length)
}

/** Up to seven categories, biggest first: every board shows the same facts. */
export function boards(data: WrappedData): Board[] {
  return named(data).map((category, index) => {
    const [tone, sticker] = TONES[index]
    return {
      key: category.id,
      label: category.label.toLocaleUpperCase('es'),
      name: category.label,
      share: category.share,
      totalCrc: category.total.totalCrc,
      count: category.count,
      topMerchant: category.topMerchant,
      merchants: category.merchants,
      tone,
      sticker,
    }
  })
}

/** What is left after the boards, as one line under the stack; null when nothing is. */
export function closing(data: WrappedData): string | null {
  const shown = named(data)
  const rest = (data.categories ?? []).filter((category) => !shown.includes(category))
  if (rest.length === 0) return null
  const share = formatPercent(rest.reduce((sum, category) => sum + category.share, 0))
  return `Y ${plural(rest.length, 'categoría', 'categorías')} más: ${share}`
}

/** Board heights in cqb: each its base plus its share of what is spare. */
export function heights(list: readonly Board[]): number[] {
  const spare = Math.max(0, COLUMN.height - list.length * COLUMN.base)
  const shares = list.reduce((sum, board) => sum + board.share, 0)
  return list.map((board) => Math.min(COLUMN.cap, COLUMN.base + (shares > 0 ? (board.share / shares) * spare : 0)))
}

/** What an open board says to assistive tech before its list. */
export function more(board: Board): [string, string] {
  return [plural(board.count, 'compra', 'compras'), `Sobre todo en ${board.topMerchant}`]
}

/** The open board's own facts, under its name. */
export function facts(board: Board): string {
  return `${plural(board.count, 'compra', 'compras')} · ${formatPercent(board.share)}`
}

/** What a board opens into: its merchants, biggest first. */
export function merchantRows(board: Board): RankRow[] {
  return board.merchants.map((merchant, index) => ({ key: merchant.key, lead: String(index + 1), name: merchant.name, amount: formatColones(merchant.totalCrc) }))
}

export function merchantsLabel(board: Board): string {
  return `Donde más gastaste en ${board.name}`
}

export function describe(data: WrappedData): string {
  const rest = closing(data)
  return `En qué se te fue: ${boards(data)
    .map((board) => `${board.name}, ${formatPercent(board.share)}`)
    .join('; ')}.${rest ? ` ${rest}.` : ''}`
}
