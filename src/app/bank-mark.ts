import { BANK_MARKS, type BankId } from '../domain/types'

/** The two lines of the product's name, and what a screen reader always hears. */
export const SITE_NAME = 'BAC Wrapped'

const ALL_BANKS = Object.keys(BANK_MARKS) as BankId[]

/** The banks of a set of statements: BAC first when present, then the others in the order their first statement appears. */
export function listBanks(statements: readonly { bank: BankId }[]): BankId[] {
  const banks = new Set<BankId>()
  for (const statement of statements) banks.add(statement.bank)
  return banks.has('bac') ? ['bac', ...[...banks].filter((bank) => bank !== 'bac')] : [...banks]
}

/** Development: `?banks=bcr,promerica` forces a combination, to look at the wordmark without the files. */
export function readForcedBanks(search: string): BankId[] | null {
  const value = new URLSearchParams(search).get('banks')
  if (value === null) return null
  return listBanks(value.split(',').flatMap((id) => (ALL_BANKS.includes(id as BankId) ? [{ bank: id as BankId }] : [])))
}

/**
 * The lines the mark is sized for when it names other banks (0 when it names none):
 * the type is set so that many lines take about a third of the screen, at most five.
 */
export function markRows(banks: readonly BankId[]): number {
  const others = banks.filter((bank) => bank !== 'bac').length
  return others === 0 ? 0 : Math.min(others + 1, 5)
}

export interface Wordmark {
  /**
   * The lines to fit. The fitter breaks only at plain spaces: a no-break space glues `BAC` to the first
   * name, and each plus to the name after it, so `BAC` never stands alone and a line never ends in a plus.
   */
  lines: string[]
  /** `BAC` is crossed out: there are statements, and none is from BAC. */
  struck: boolean
}

/**
 * What the wordmark shows for the banks loaded. No bank, or only BAC:
 * `BAC / WRAPPED`. Other banks without BAC: `BAC` crossed out, with the first
 * bank's mark beside it and the rest joined by plus signs. BAC with others:
 * `BAC + NAME + NAME`.
 */
export function wordmarkFor(banks: readonly BankId[]): Wordmark {
  const others = banks.filter((bank) => bank !== 'bac').map((bank) => BANK_MARKS[bank].toUpperCase())
  if (others.length === 0) return { lines: ['BAC', 'WRAPPED'], struck: false }
  const struck = !banks.includes('bac')
  // Beside a crossed-out `BAC` the name starts with a hair space: with the word space it keeps the two
  // apart, and leaves the strike room to end before the name.
  const first = struck ? `BAC\u00a0\u200a${others[0]}` : `BAC\u00a0+\u00a0${others[0]}`
  // A mark of one or two letters (`BN`) never takes a line to itself: it stays with the name before it.
  const rest = others.slice(1).map((name) => `${name.length <= 2 ? '\u00a0' : ' '}+\u00a0${name}`)
  return { lines: [first + rest.join(''), 'WRAPPED'], struck }
}
