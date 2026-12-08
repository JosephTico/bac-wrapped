import { formatPercent, plural } from '../../format'
import type { CategoryStat, WrappedData } from '../../insights/types'
import type { Tone } from '../kit'

export const HEADING = 'EN QUÉ SE TE FUE'

/** After the quiz, which asks where most of the money went, this story opens as its full answer. */
export function teaser(data: WrappedData): string {
  return data.quiz ? 'Esta es la respuesta completa: así se repartió tu plata.' : 'El banco no te dice en qué se te va la plata.'
}

/**
 * The column, in % of the frame: boards stack from `top` and take at most
 * `height` between them, which leaves room for the closing line above y 84.
 * A board is `base` tall plus its share of what is spare, up to `cap`, so
 * none is mostly empty; an open one is `open` tall. From `big` a board
 * letters its label at headline size.
 */
export const COLUMN = { top: 21, height: 59, to: 84, base: 5.6, cap: 11, open: 24, big: 8.5 } as const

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

/** Board heights in cqb: at rest, or with the board at `open` expanded and the others giving way. */
export function heights(list: readonly Board[], open: number | null): number[] {
  const closed = list.filter((_, index) => index !== open)
  const spare = Math.max(0, COLUMN.height - (open === null ? 0 : COLUMN.open) - closed.length * COLUMN.base)
  const shares = closed.reduce((sum, board) => sum + board.share, 0)
  return list.map((board, index) => (index === open ? COLUMN.open : Math.min(COLUMN.cap, COLUMN.base + (shares > 0 ? (board.share / shares) * spare : 0))))
}

/** What an open board adds under its row. */
export function more(board: Board): [string, string] {
  return [plural(board.count, 'compra', 'compras'), `Sobre todo en ${board.topMerchant}`]
}

export function describe(data: WrappedData): string {
  const rest = closing(data)
  return `En qué se te fue: ${boards(data)
    .map((board) => `${board.name}, ${formatPercent(board.share)}`)
    .join('; ')}.${rest ? ` ${rest}.` : ''}`
}
