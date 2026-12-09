/** A sum of money as the app prints one: `₡` anywhere, or `$` before a digit. */
const MONEY = /₡|\$\s?\d/

/** A word as the amounts switch compares it: lower case, without the punctuation or the ellipsis a line may wrap it in. */
const fold = (word: string) => word.toLocaleLowerCase('es').replace(/^[(¿¡«"]+|[.,;:!?…)»"]+$/gu, '')

/**
 * The words of the year's names that look like a sum. A shop called
 * `Todo a $5` is not a sum and nobody on this side chose its name, so the
 * amounts switch lets those words through. A name is every string the data
 * keeps under `name` or `merchant`.
 */
export function signedNames(data: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(data)) for (const item of data) signedNames(item, found)
  else if (data && typeof data === 'object') {
    for (const [key, value] of Object.entries(data)) {
      if (typeof value !== 'string') signedNames(value, found)
      else if (key === 'name' || key === 'merchant') for (const word of value.split(/\s+/)) if (/[₡$]/.test(word)) found.add(fold(word))
    }
  }
  return found
}

/** True when `text` carries a sum outside the words of a name. */
export function carriesSum(text: string, names: ReadonlySet<string>): boolean {
  if (!MONEY.test(text)) return false
  if (names.size === 0) return true
  return MONEY.test(
    text
      .split(/\s+/)
      .filter((word) => !names.has(fold(word)))
      .join(' '),
  )
}
