import { formatLongDate } from '../../format'

/** `14 de marzo – 2 de diciembre`: the date range a tag prints under a figure. */
export function dateRange(from: string, to: string): string {
  return `${formatLongDate(from)} – ${formatLongDate(to)}`
}

/** What a touch label says: every one starts with the verb, and each gesture has one wording in every story. */
export const TOUCH = {
  /** One element that turns over. */
  turn: 'Tocá para darle vuelta',
  /** A group where any one turns over. */
  turnOne: 'Tocá uno para darle vuelta',
  /** The element opens, or comes to the front. */
  open: 'Tocá para ver',
  /** One of several is the answer. */
  choose: 'Tocá tu respuesta',
  /** `cover`, the only label that points at no element: the way to the next story. An arrow is drawn before it, pointing the way the finger moves. */
  start: 'Deslizá para empezar',
} as const

export type TouchGesture = keyof typeof TOUCH

/** What a label says instead to a person with a mouse and no touch screen, where its own words would not be true. */
export const TOUCH_WITH_MOUSE: Partial<Record<TouchGesture, string>> = {
  start: 'Hacé clic para empezar',
}
