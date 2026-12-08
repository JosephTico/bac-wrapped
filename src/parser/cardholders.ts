import type { Cardholder, ParsedStatement, StatementSet } from '../domain/types'

/** `ANA /MORA` → `['ANA', 'MORA']`; `ANA /` → `['ANA']`. */
function nameTokens(printed: string): string[] {
  return printed.toUpperCase().replace(/\//g, ' ').split(/\s+/).filter(Boolean)
}

/**
 * True when `short` is `long` printed with less room: every token equal except
 * the last one of `short`, which may be cut (`ANA /MO` inside `ANA /MORA`).
 */
function isCutOf(short: string[], long: string[]): boolean {
  if (short.length > long.length) return false
  return short.every((token, index) => (index === short.length - 1 ? long[index].startsWith(token) : long[index] === token))
}

/**
 * Groups printed names into people. Longest names lead; a shorter cut joins
 * the one person it can be a cut of and stays apart when it fits several.
 */
function groupNames(printed: Iterable<string>): Map<string, string> {
  const unique = [...new Set([...printed].map((name) => nameTokens(name).join(' ')))]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length || a.localeCompare(b))
  const keys: string[] = []
  const keyOf = new Map<string, string>()
  for (const name of unique) {
    const tokens = name.split(' ')
    const owners = keys.filter((key) => isCutOf(tokens, key.split(' ')))
    const key = owners.length === 1 ? owners[0] : name
    if (key === name) keys.push(name)
    keyOf.set(name, key)
  }
  return keyOf
}

/** Maps every printed cardholder in the statements to its cardholder key. */
function cardholderKeys(statements: readonly ParsedStatement[]): (printed: string) => string {
  const printed = statements.flatMap((statement) => statement.transactions.flatMap((row) => (row.cardholder ? [row.cardholder] : [])))
  const keyOf = groupNames(printed)
  return (name) => {
    const normalised = nameTokens(name).join(' ')
    return keyOf.get(normalised) ?? normalised
  }
}

/** Everyone printed on a card, principals first, then by number of purchases. */
export function listCardholders(statements: readonly ParsedStatement[]): Cardholder[] {
  const keyOf = cardholderKeys(statements)
  const principals = new Set(statements.flatMap((statement) => statement.accounts.flatMap((account) => account.principalCard ?? [])))
  const people = new Map<string, Cardholder>()
  for (const row of statements.flatMap((statement) => statement.transactions)) {
    if (!row.cardholder) continue
    const key = keyOf(row.cardholder)
    let person = people.get(key)
    if (!person) {
      person = { key, name: key.split(' ').map((word) => word.charAt(0) + word.slice(1).toLowerCase()).join(' '), cards: [], principal: false, purchases: 0 }
      people.set(key, person)
    }
    if (row.card && !person.cards.includes(row.card)) {
      person.cards.push(row.card)
      person.principal ||= principals.has(row.card)
    }
    if (row.kind === 'purchase') person.purchases += 1
  }
  return [...people.values()].sort(
    (a, b) => Number(b.principal) - Number(a.principal) || b.purchases - a.purchases || a.name.localeCompare(b.name),
  )
}

/** The set without the card rows of the given cardholders; `statements` keep every row as read. */
export function excludeCardholders(set: StatementSet, keys: readonly string[]): StatementSet {
  if (keys.length === 0) return set
  const excluded = new Set(keys)
  const keyOf = cardholderKeys(set.statements)
  return { ...set, transactions: set.transactions.filter((row) => !row.cardholder || !excluded.has(keyOf(row.cardholder))) }
}
