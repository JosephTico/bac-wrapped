/** What an amount becomes on a poster shared with `Ocultar montos` on. */
export const MASKED_COLONES = '₡ •••'
export const MASKED_DOLLARS = '$ •••'

/**
 * Masks a formatted amount (`₡1 250 000`, `$1 234,56`) when `hide` is true,
 * keeping only its currency sign. Counts, dates and percentages are not
 * amounts: do not pass them here.
 */
export function maskAmount(formatted: string, hide: boolean): string {
  if (!hide) return formatted
  return formatted.includes('$') ? MASKED_DOLLARS : MASKED_COLONES
}

/**
 * Masks a person's name when `hide` is true: every letter and digit becomes
 * `•`, spaces and punctuation stay, so `María J. Solís` prints as
 * `••••• •. •••••` and the layout keeps its word lengths.
 */
export function maskName(text: string, hide: boolean): string {
  return hide ? text.replace(/[\p{L}\p{N}]/gu, '•') : text
}
