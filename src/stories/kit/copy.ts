import { formatLongDate } from '../../format'

/** `14 de marzo – 2 de diciembre`: the date range a tag prints under a figure. */
export function dateRange(from: string, to: string): string {
  return `${formatLongDate(from)} – ${formatLongDate(to)}`
}

/** What a touch label says, one wording per gesture, the same in every story. */
export const TOUCH = {
  /** The element turns over. */
  turn: 'Dale vuelta',
  /** The element opens, or comes to the front. */
  open: 'Tocá para ver',
  /** One of several is the answer. */
  choose: 'Elegí una',
  /** The whole screen: the only label that does not point at an element. */
  start: 'Tocá para empezar',
} as const

export type TouchGesture = keyof typeof TOUCH
