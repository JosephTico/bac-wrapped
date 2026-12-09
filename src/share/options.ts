import type { StoryDefinition } from '../stories/types'

/** What the poster may print. Each share sheet switch is on when the image shows that thing. */
export interface PosterOptions {
  /**
   * No sum of money is printed, in any form: no figure, no currency sign, no
   * placeholder. The poster is laid out without them; counts, shares, dates
   * and bars stay. The inverse of the `Montos` switch: false by default, true
   * on a story with `privateAmounts` until the user turns `Montos` on.
   */
  hideAmounts: boolean
  /** Text the user typed (SINPE memos) is left out. The inverse of the `Descripciones` switch. */
  hideDescriptions: boolean
  /** Names of people print as dots. The inverse of `Nombres`: true on a `hidesNames` story until it is turned on. */
  hideNames: boolean
}

/** Nothing hidden: what a story without privacy flags starts from. */
export const DEFAULT_POSTER_OPTIONS: PosterOptions = { hideAmounts: false, hideDescriptions: false, hideNames: false }

/**
 * What a story's poster hides before the user touches a switch. The share
 * sheet opens with it and the share bar's direct download uses it, so a
 * story about people or pay never leaves the device more revealing than the
 * user asked for.
 */
export function defaultPosterOptions(story: Pick<StoryDefinition, 'privateAmounts' | 'hidesNames'>): PosterOptions {
  return { hideAmounts: story.privateAmounts === true, hideDescriptions: false, hideNames: story.hidesNames === true }
}
