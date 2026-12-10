/**
 * The statements read so far, laid out as a calendar: which months of the
 * year are loaded, with what kind of statement, and what is missing.
 */

import { BANK_NAMES, type BankId, type ParsedStatement, type ProductKind } from '../domain/types'
import { formatMonthName } from '../format'
// The pure module, not the insights index: the calendar shows the year the Wrapped will be about, by the same rule.
import { inDominantYear } from '../insights/dates'
import { shownStatements, type FileEntry } from './files'

/**
 * One kind of statement in one month. `full`: every product of the kind that is expected that month is loaded.
 * `partial`: some are. `missing`: none is, and at least one is expected. `none`: nothing loaded, nothing expected.
 */
export type SlotState = 'none' | 'missing' | 'partial' | 'full'

/** A card or an account, as the statements name it. */
export interface Product {
  key: string
  bank: BankId
  /** The name an unknown bank's statement prints. */
  bankName?: string
  kind: ProductKind
  /** Masked label, safe to render: `VISA ···1234`. */
  label: string
}

/** A file's part in one month: the statements of that month it holds. */
export interface MonthFile {
  entryId: number
  name: string
  /** Statements the whole file adds; a consolidated PDF holds several, and they are removed together. */
  total: number
  /** Calendar months the whole file's statements fall in: a list of transactions covers one per statement. */
  months: number
  statements: ParsedStatement[]
}

export interface CalendarMonth {
  /** `YYYY-MM`. */
  month: string
  card: SlotState
  account: SlotState
  files: MonthFile[]
  /** Products expected this month and not loaded. */
  missing: Product[]
  /**
   * The story uses something of this month. False only outside the year, when none of the month's
   * statements holds a movement of the year (a statement cut in January can hold December's).
   */
  counted: boolean
}

export interface Calendar {
  /** The year the Wrapped will be about. */
  year: number
  /** The twelve months of `year`. */
  months: CalendarMonth[]
  /** Months with statements outside `year`, in order: the story leaves them out. */
  outside: CalendarMonth[]
}

/** The account's label names debit too: at most banks a debit card's movements are on the savings account's statement. */
export const KIND_LABELS: Record<ProductKind, string> = {
  'credit-card': 'Tarjeta de crédito',
  'bank-account': 'Ahorros/Tarjeta de débito',
}

const monthOf = (statement: ParsedStatement) => statement.statementDate.slice(0, 7)

/**
 * The calendar of the statements read, or null before the first one.
 *
 * A statement belongs to the month of its cut date. A product is what one
 * statement covers (a card account with its additional cards is one statement,
 * so one product). It is expected in every month from its first statement to
 * its last, the same rule for every product: a card opened in June is not
 * missed in March, and a month where one of two cards has no statement is not
 * complete.
 */
export function buildCalendar(entries: readonly FileEntry[]): Calendar | null {
  const read = entries.filter((entry) => entry.status === 'read')
  const statements = read.flatMap(shownStatements)
  if (statements.length === 0) return null
  const { year } = inDominantYear({ statements, accounts: [], transactions: statements.flatMap((statement) => statement.transactions) })

  const products = new Map<string, Product & { first: string; last: string }>()
  const loaded = new Map<string, Set<string>>()
  for (const statement of statements) {
    const month = monthOf(statement)
    const key = [statement.bank, statement.bankName ?? '', statement.kind, ...statement.accounts.map((account) => account.id).sort()].join('|')
    const known = products.get(key)
    if (!known) {
      const label = statement.accounts.map((account) => account.label).join(', ')
      products.set(key, { key, bank: statement.bank, bankName: statement.bankName, kind: statement.kind, label, first: month, last: month })
    } else {
      if (month < known.first) known.first = month
      if (month > known.last) known.last = month
    }
    loaded.set(month, (loaded.get(month) ?? new Set()).add(key))
  }

  const inYear = (date: string) => date.startsWith(`${year}-`)

  const build = (month: string): CalendarMonth => {
    const here = loaded.get(month) ?? new Set<string>()
    const missing = [...products.values()]
      .filter((product) => product.first <= month && month <= product.last && !here.has(product.key))
      .map(({ key, bank, bankName, kind, label }): Product => ({ key, bank, bankName, kind, label }))
    const slot = (kind: ProductKind): SlotState => {
      const some = [...here].some((key) => products.get(key)!.kind === kind)
      const lacks = missing.some((product) => product.kind === kind)
      return some ? (lacks ? 'partial' : 'full') : lacks ? 'missing' : 'none'
    }
    const files = read.flatMap((entry): MonthFile[] => {
      const shown = shownStatements(entry)
      const inMonth = shown.filter((statement) => monthOf(statement) === month)
      if (inMonth.length === 0) return []
      const months = new Set(shown.map(monthOf)).size
      return [{ entryId: entry.id, name: entry.name, total: shown.length, months, statements: inMonth }]
    })
    const counted =
      inYear(month) || files.some((file) => file.statements.some((statement) => statement.transactions.some((tx) => inYear(tx.date))))
    return { month, card: slot('credit-card'), account: slot('bank-account'), files, missing, counted }
  }

  return {
    year,
    months: Array.from({ length: 12 }, (_, index) => build(`${year}-${String(index + 1).padStart(2, '0')}`)),
    outside: [...loaded.keys()]
      .filter((month) => !inYear(month))
      .sort()
      .map(build),
  }
}

/** `marzo`, or `diciembre 2025` for a month outside the calendar's year. */
export function monthTitle(month: string, year: number): string {
  const name = formatMonthName(month)
  return month.startsWith(`${year}-`) ? name : `${name} ${month.slice(0, 4)}`
}

/**
 * A column's head: the month's initial, which is all a phone has room for, the rest of its three
 * letters, and two digits of its year when the month is outside the calendar's year.
 */
export function monthHead(month: string, year: number): { initial: string; rest: string; year?: string } {
  const name = formatMonthName(month).slice(0, 3)
  return { initial: name[0], rest: name.slice(1), ...(month.startsWith(`${year}-`) ? {} : { year: month.slice(2, 4) }) }
}

/**
 * Months outside the year sit under their own month's column of the year's table,
 * unless two of them are the same month of different years: then they go one after another.
 */
export function alignsWithYear(months: readonly Pick<CalendarMonth, 'month'>[]): boolean {
  return new Set(months.map((cell) => cell.month.slice(5))).size === months.length
}

/** A month cell read out: `marzo: tarjeta de crédito y ahorros o tarjeta de débito`, `abril: tarjeta de crédito, falta 1 estado de cuenta`. */
export function describeMonth(cell: CalendarMonth, year: number): string {
  const has = (state: SlotState) => state === 'full' || state === 'partial'
  const kinds = [has(cell.card) && 'tarjeta de crédito', has(cell.account) && 'ahorros o tarjeta de débito'].filter(Boolean)
  const lacks = cell.missing.length
  const gap = lacks === 0 ? null : lacks === 1 ? 'falta 1 estado de cuenta' : `faltan ${lacks} estados de cuenta`
  const said = [kinds.join(' y '), gap].filter(Boolean).join(', ')
  return `${monthTitle(cell.month, year)}: ${said || 'sin estados de cuenta'}`
}

/** The bank's name in a row: an unknown bank goes by the name its statement prints. */
const bankName = ({ bank, bankName }: { bank: BankId; bankName?: string }) => (bank === 'other' && bankName ? bankName : BANK_NAMES[bank])

/** `BAC · Tarjeta de crédito · VISA ···1234`. */
export function statementLine(statement: Pick<ParsedStatement, 'bank' | 'bankName' | 'kind' | 'accounts'>): string {
  return [bankName(statement), KIND_LABELS[statement.kind], statement.accounts.map((account) => account.label).join(', ')].join(' · ')
}

/** `BAC · Tarjeta de crédito · VISA ···1234`, for a product that has no statement in a month. */
export function productLine(product: Product): string {
  return [bankName(product), KIND_LABELS[product.kind], product.label].join(' · ')
}

const monthList = new Intl.ListFormat('es-CR', { type: 'conjunction' })

/** What is missing in the year, as a sentence for those who cannot see the calendar; null when nothing is. */
export function missingSentence(calendar: Calendar): string | null {
  const months = calendar.months.filter((cell) => cell.missing.length > 0).map((cell) => formatMonthName(cell.month))
  return months.length === 0 ? null : `Faltan estados de cuenta de ${monthList.format(months)}.`
}
