import { BANK_MARKS, type BankId, type ParsedStatement } from '../domain/types'

/** The two lines of the product's name, and what a screen reader always hears. */
export const SITE_NAME = 'BAC Wrapped'

const BAC = BANK_MARKS.bac.toUpperCase()

/** The longest label made from a printed name, spaces included: `DAVIVIENDA` has ten letters, `MUTUAL CARTAGO` fourteen. */
const LABEL_MAX = 14
/** A single word longer than this is no label: the fitter cannot break it, and it would be set too small to read. */
const WORD_MAX = 16
/** What the mark calls a bank whose printed name gives no usable label. */
const LABEL_FALLBACK = 'OTRO'

const table = (...list: string[]): Record<string, true> => Object.fromEntries(list.map((word) => [word, true]))
const listed = (words: Record<string, true>, word: string) => Object.hasOwn(words, word.toLowerCase())

/** Words that say what kind of institution it is, not which one. */
const GENERIC = table('banco', 'bank', 'grupo', 'financiero', 'financiera', 'corporación', 'corporacion', 'cooperativa', 'asociación', 'asociacion')
/** Legal forms, with or without their dots: S.A., R.L., S.R.L., Ltda. */
const LEGAL = table('sa', 'rl', 'srl', 'ltda', 'inc')
/** Words a name is cut at: what follows them describes the bank (`de Ahorro y Préstamo`, `y de Desarrollo Comunal`). */
const CONNECTORS = table('de', 'del', 'la', 'el', 'los', 'las', 'y', 'e', 'para', 'en')

/**
 * The wordmark's label for a bank the app does not know, from the name its
 * statement prints. `Banco`, the legal form and `de Costa Rica` go; the name is
 * cut at its first connector; of what is left, the leading words that fit in
 * fourteen characters stay, glued so they share a line. A name with nothing
 * left gives its initials (`Banco de Costa Rica` → `BCR`), and one that still
 * gives nothing usable is `OTRO`.
 */
export function markLabel(printedName: string): string {
  const words = printedName
    .replace(/\bde\s+costa\s+rica\b|\bcosta\s+rica\b/gi, ' ')
    .split(/[^\p{L}\p{N}.&]+/u)
    .map((word) => word.replace(/\.+$/, ''))
    .filter(Boolean)
    .filter((word) => !listed(LEGAL, word.replace(/\./g, '')))
  const isFiller = (word: string) => listed(GENERIC, word) || listed(CONNECTORS, word)
  const start = words.findIndex((word) => !isFiller(word))
  const head: string[] = []
  for (const word of start === -1 ? [] : words.slice(start)) {
    if (listed(CONNECTORS, word)) break
    if (head.length > 0 && [...head, word].join(' ').length > LABEL_MAX) break
    head.push(word)
  }
  const label = head.join('\u00a0').toLocaleUpperCase('es')
  if (/\p{L}/u.test(label) && head[0].length <= WORD_MAX) return label
  const initials = printedName
    .split(/[^\p{L}]+/u)
    .filter((word) => word && !listed(CONNECTORS, word) && !listed(LEGAL, word))
    .map((word) => word[0])
    .join('')
    .toLocaleUpperCase('es')
  return initials.length >= 2 && initials.length <= 5 ? initials : LABEL_FALLBACK
}

/**
 * The wordmark's labels for a set of statements: `BAC` first when present, then
 * each other bank once, in the order its first statement appears. A known bank
 * has its own mark; an unknown one gets a label from its printed name.
 */
export function listMarks(statements: readonly Pick<ParsedStatement, 'bank' | 'bankName'>[]): string[] {
  const marks = new Set<string>()
  for (const { bank, bankName } of statements) marks.add(bank === 'other' ? markLabel(bankName ?? '') : BANK_MARKS[bank].toUpperCase())
  return marks.has(BAC) ? [BAC, ...[...marks].filter((mark) => mark !== BAC)] : [...marks]
}

/** State banks: the run names them together, before the private ones. */
const STATE_BANKS: readonly BankId[] = ['bcr', 'bn']

/**
 * Banks the app has no parser for and reads with AI, named in the run all the
 * same. Banco Popular is one of the country's largest: left out, the run would
 * read as "not supported", and it is supported. Marks as the wordmark sets them.
 */
const READ_WITH_AI_MARKS: readonly string[] = ['POPULAR']

/**
 * What the upload page's opening runs the wordmark through: the other banks
 * among these (the registry's), the state banks first, then the ones read
 * with AI worth naming, then the private banks in the registry's order.
 */
export function runMarks(banks: readonly BankId[]): string[] {
  const others = banks.filter((bank) => bank !== 'bac' && bank !== 'other')
  const marks = (list: readonly BankId[]) => listMarks(list.map((bank) => ({ bank })))
  return [
    ...marks(others.filter((bank) => STATE_BANKS.includes(bank))),
    ...READ_WITH_AI_MARKS,
    ...marks(others.filter((bank) => !STATE_BANKS.includes(bank))),
  ]
}

/** The mark names no bank of the person's: it reads `BAC / WRAPPED`. */
export function isPlainMark(marks: readonly string[]): boolean {
  return marks.every((mark) => mark === BAC)
}

/**
 * Development: `?banks=bcr,promerica` forces a combination, to look at the wordmark without the files.
 * An entry that is not a bank's id is taken as the name an unknown bank prints: `?banks=Banco Popular y de Desarrollo Comunal`.
 */
export function readForcedMarks(search: string): string[] | null {
  const value = new URLSearchParams(search).get('banks')
  if (value === null) return null
  return listMarks(
    value
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => (entry in BANK_MARKS && entry !== 'other' ? { bank: entry as BankId } : { bank: 'other', bankName: entry })),
  )
}

/**
 * The lines the mark is sized for when it names other banks (0 when it names none):
 * the type is set so that many lines take about a third of the screen, at most five.
 */
export function markRows(marks: readonly string[]): number {
  const others = marks.filter((mark) => mark !== BAC).length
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
 * What the wordmark shows for the banks loaded (`listMarks`). No bank, or only
 * BAC: `BAC / WRAPPED`. Other banks without BAC: `BAC` crossed out, with the
 * first bank's mark beside it and the rest joined by plus signs. BAC with
 * others: `BAC + NAME + NAME`.
 */
export function wordmarkFor(marks: readonly string[]): Wordmark {
  const others = marks.filter((mark) => mark !== BAC)
  if (others.length === 0) return { lines: [BAC, 'WRAPPED'], struck: false }
  const struck = !marks.includes(BAC)
  // Beside a crossed-out `BAC` the name starts with a hair space: with the word space it keeps the two
  // apart, and leaves the strike room to end before the name.
  const first = struck ? `${BAC}\u00a0\u200a${others[0]}` : `${BAC}\u00a0+\u00a0${others[0]}`
  // A mark of one or two letters (`BN`) never takes a line to itself: it stays with the name before it.
  const rest = others.slice(1).map((name) => `${name.length <= 2 ? '\u00a0' : ' '}+\u00a0${name}`)
  return { lines: [first + rest.join(''), 'WRAPPED'], struck }
}
