import type { PosterOptions } from './options'
import { carriesSum, signedNames } from './sums'

/**
 * What a story's description may say. The story on screen says everything
 * (`ALL_SHOWN`); the description of a poster follows the share sheet's
 * switches by the poster's own rules (`shownWith`): what the picture leaves
 * out is null here, and the sentence is built without it.
 */
export interface Shown {
  /** Sums of money are said. */
  readonly amounts: boolean
  /** A formatted sum, or null where amounts are hidden. */
  money(formatted: string): string | null
  /** A person's name, or null where names are hidden: the picture prints dots, a description says nothing. */
  name(text: string): string | null
  /** What a person typed (a SINPE memo), or null where descriptions are hidden or it names a hidden sum. */
  typed(text: string): string | null
  /** A sentence somebody else wrote (the engine's, the AI's), or null where it names a hidden sum. */
  prose(text: string): string | null
}

export const ALL_SHOWN: Shown = { amounts: true, money: (formatted) => formatted, name: (text) => text, typed: (text) => text, prose: (text) => text }

/** What the poster drawn from `data` with these options shows. */
export function shownWith(options: PosterOptions, data: unknown): Shown {
  const names = options.hideAmounts ? signedNames(data) : new Set<string>()
  const prose = (text: string) => (options.hideAmounts && carriesSum(text, names) ? null : text)
  return {
    amounts: !options.hideAmounts,
    money: (formatted) => (options.hideAmounts ? null : formatted),
    name: (text) => (options.hideNames ? null : text),
    typed: (text) => (options.hideDescriptions ? null : prose(text)),
    prose,
  }
}

/** A sentence or a part of one, or null when one of its values is hidden: `` say`Gastaste ${sum}.` ``. */
export function say(strings: TemplateStringsArray, ...values: (string | number | null)[]): string | null {
  if (values.includes(null)) return null
  return strings.reduce((text, part, index) => text + part + (values[index] ?? ''), '')
}

/** The sentences that are there, in order, as one text. */
export function sentences(...parts: (string | null | undefined | false)[]): string {
  return parts.filter((part): part is string => Boolean(part)).join(' ')
}
