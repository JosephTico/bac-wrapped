import type { StoryDefinition } from '../stories/types'

/** What the poster may print, as the share sheet's switches leave it. */
export interface PosterOptions {
  /**
   * Every amount prints as `₡ •••`; bars keep their proportions. The switch
   * is `Ocultar montos` (off by default), or `Mostrar montos` on a story
   * with `privateAmounts`, where amounts stay hidden until it is turned on.
   */
  hideAmounts: boolean
  /** `Ocultar descripciones`: text the user typed (SINPE memos) is left out. */
  hideDescriptions: boolean
  /** Names of people print as dots. True on a `hidesNames` story until `Mostrar nombres` is turned on. */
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
