/**
 * Masks a person's name when `hide` is true: every letter and digit becomes
 * `•`, spaces and punctuation stay, so `María J. Solís` prints as
 * `••••• •. •••••` and the layout keeps its word lengths.
 */
export function maskName(text: string, hide: boolean): string {
  return hide ? text.replace(/[\p{L}\p{N}]/gu, '•') : text
}
