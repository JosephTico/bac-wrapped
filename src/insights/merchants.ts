import type { MerchantQuery } from '../ai/types'
import type { Currency, StatementSet, Transaction } from '../domain/types'
import { inDominantYear } from './dates'
import { MERCHANT_RULES } from './merchantRules'
import { usableSet } from './usable'
import { DEFAULT_CRC_PER_USD } from './money'
import { canonicalCity, guessMerchant, guessPlace, normalizeMerchant } from './normalize'
import type { MerchantInfo } from './types'

/** Card rows that make up spend: purchases add, refunds subtract, taxes add. */
export function isSpendRow(tx: Transaction): boolean {
  return tx.kind === 'purchase' || tx.kind === 'refund' || tx.kind === 'tax'
}

export interface MerchantGroup {
  key: string
  /** Spend rows of this merchant in statement order. */
  rows: Transaction[]
  /** Distinct purchase and refund descriptors, most frequent first. */
  descriptors: string[]
  /** The `Lugar` seen most often, as printed. */
  place: string | null
  currencies: Currency[]
  purchases: number
  /** Net spend in colones-equivalent. */
  netCrc: number
}

function mostFrequent(counts: Map<string, number>): string[] {
  return [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([value]) => value)
}

/**
 * Every spend row grouped by merchant key. A tax row `IVA -<merchant>` prints
 * a shorter cut of the name, so it joins the purchase key it is a prefix of
 * (or that is a prefix of it) when there is no exact match.
 */
export function groupMerchants(set: StatementSet, crcPerUsd: number): Map<string, MerchantGroup> {
  const keyed: [Transaction, string][] = []
  const purchaseKeys = new Set<string>()
  for (const tx of set.transactions) {
    if (!isSpendRow(tx)) continue
    const key = normalizeMerchant(tx.description, tx.place)
    keyed.push([tx, key])
    if (tx.kind === 'purchase') purchaseKeys.add(key)
  }

  const groups = new Map<string, MerchantGroup>()
  const descriptorCounts = new Map<string, Map<string, number>>()
  const placeCounts = new Map<string, Map<string, number>>()
  for (const [tx, rawKey] of keyed) {
    const key = tx.kind === 'tax' ? taxOwner(rawKey, purchaseKeys) : rawKey
    let group = groups.get(key)
    if (!group) {
      group = { key, rows: [], descriptors: [], place: null, currencies: [], purchases: 0, netCrc: 0 }
      groups.set(key, group)
      descriptorCounts.set(key, new Map())
      placeCounts.set(key, new Map())
    }
    group.rows.push(tx)
    const crc = tx.currency === 'CRC' ? tx.amount : tx.amount * crcPerUsd
    group.netCrc += tx.kind === 'refund' ? -crc : crc
    if (tx.kind === 'purchase') group.purchases += 1
    if (!group.currencies.includes(tx.currency)) group.currencies.push(tx.currency)
    if (tx.kind === 'tax') continue
    const descriptors = descriptorCounts.get(key)!
    descriptors.set(tx.description, (descriptors.get(tx.description) ?? 0) + 1)
    if (tx.place) {
      const places = placeCounts.get(key)!
      places.set(tx.place, (places.get(tx.place) ?? 0) + 1)
    }
  }
  for (const group of groups.values()) {
    group.descriptors = mostFrequent(descriptorCounts.get(group.key)!)
    group.place = mostFrequent(placeCounts.get(group.key)!)[0] ?? null
    group.currencies.sort()
  }
  return groups
}

function taxOwner(key: string, purchaseKeys: Set<string>): string {
  if (purchaseKeys.has(key)) return key
  let best: string | null = null
  for (const candidate of purchaseKeys) {
    const shorter = candidate.length < key.length ? candidate : key
    if (shorter.length < 5) continue
    if ((candidate.startsWith(key) || key.startsWith(candidate)) && (!best || candidate.length > best.length)) {
      best = candidate
    }
  }
  return best ?? key
}

function toQuery(group: MerchantGroup): MerchantQuery {
  return {
    key: group.key,
    descriptors: group.descriptors.slice(0, 3),
    place: group.place,
    currencies: group.currencies,
  }
}

/** One query per merchant with a purchase in the year `buildWrapped` describes, highest spend first. */
export function listMerchants(set: StatementSet): MerchantQuery[] {
  return [...groupMerchants(inDominantYear(usableSet(set)).set, DEFAULT_CRC_PER_USD).values()]
    .filter((group) => group.purchases > 0)
    .sort((a, b) => b.netCrc - a.netCrc || (a.key < b.key ? -1 : 1))
    .map(toQuery)
}

/** Rules sharing a key carry the same fields, so the first one per key stands for the merchant. */
const RULES_BY_KEY: Record<string, MerchantInfo> = {}
for (const { key, name, category, online, country, city } of MERCHANT_RULES) {
  RULES_BY_KEY[key] ??= { key, name, category, online, country, city }
}

/** The curated rule for a normalised merchant key, or null when there is none. */
export function lookupMerchantRule(key: string): MerchantInfo | null {
  const rule = RULES_BY_KEY[key]
  return rule ? { ...rule } : null
}

/** `listMerchants(set)` without the merchants a rule already classifies. Only these go to the AI. */
export function listUnknownMerchants(set: StatementSet): MerchantQuery[] {
  return listMerchants(set).filter((query) => !RULES_BY_KEY[query.key])
}

/**
 * Rule first, then the AI's answer, then the heuristic guess. An in-person
 * merchant whose source could not tell the country, or the city within the
 * country it gave, gets it from the `Lugar`; within the same country the
 * `Lugar` also completes or corrects a city the source cut short.
 */
export function resolveMerchant(group: MerchantGroup, fromAi: MerchantInfo | undefined): MerchantInfo {
  const info = lookupMerchantRule(group.key) ?? (fromAi ? { ...fromAi, key: group.key } : guessMerchant(group.key, group.descriptors, group.place))
  if (info.online) return info
  const where = guessPlace(group.place, info.country)
  if (info.country === null) {
    info.country = where.country
    info.city ??= where.city
  } else if (where.country === info.country) {
    info.city = where.city ?? info.city
  }
  info.city = canonicalCity(info.city, info.country)
  return info
}
