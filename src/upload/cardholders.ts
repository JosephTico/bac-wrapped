/**
 * Whose card purchases enter the analysis. The state is the keys of the
 * cardholders left out: everyone is in until their row is unchecked.
 */

import type { Cardholder } from '../domain/types'
import { formatCount } from '../format'

/**
 * The excluded keys that still apply to the cardholders on screen. Returns
 * `excluded` itself when nothing changes.
 * - Someone whose files were removed drops out, so they come back included.
 * - With fewer than two people there is no choice on screen, and nobody is left out.
 */
export function excludedAmong(excluded: readonly string[], cardholders: readonly Cardholder[]): readonly string[] {
  if (cardholders.length < 2) return excluded.length === 0 ? excluded : []
  const kept = excluded.filter((key) => cardholders.some((cardholder) => cardholder.key === key))
  return kept.length === excluded.length ? excluded : kept
}

export function setIncluded(excluded: readonly string[], key: string, included: boolean): readonly string[] {
  if (included) return excluded.filter((other) => other !== key)
  return excluded.includes(key) ? excluded : [...excluded, key]
}

/** `Titular · 214 compras`, `Tarjeta adicional · 1 compra`. */
export function cardholderDetail({ principal, purchases }: Pick<Cardholder, 'principal' | 'purchases'>): string {
  return `${principal ? 'Titular' : 'Tarjeta adicional'} · ${formatCount(purchases)} ${purchases === 1 ? 'compra' : 'compras'}`
}
