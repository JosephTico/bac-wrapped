import type { DateOrder, TableAmount, TableCurrency, TableStructure } from '../../ai/table'
import type { Currency } from '../../domain/types'
import { plain } from '../fees'
import { clean, last4 } from '../text'
import { type Cell, cellText, isBlank, parseCents, parseDate } from './cells'
import { wordedDirection } from './kinds'

/** One movement read from a row, before it gets a kind. Amounts are integer cents. */
export interface Movement {
  /** The sheet row it was read from. */
  row: number
  date: string
  description: string
  /** Positive. */
  cents: number
  currency: Currency
  direction: 'out' | 'in'
  /** The kind column's cell, when the structure names one. */
  code?: string
  reference?: string
  /** Last four digits of the card column's cell. */
  card?: string
  /** The balance column's cell, signed, when it holds a number. */
  balance?: number
}

/** A total or a balance a list prints outside its movements. */
export interface PrintedFigure {
  label: 'debits' | 'credits' | 'opening' | 'closing'
  currency: Currency
  cents: number
}

export interface Applied {
  movements: Movement[]
  /** Rows between the first and the last movement that hold an amount but could not be read: no valid date, amount or currency. */
  unparsed: number[]
  /** Totals and balances printed in the footer or on total lines, and a `Saldo anterior` line's balance. */
  printed: PrintedFigure[]
  /** The order the dates were read in. */
  dateOrder: DateOrder
  /** True when the structure's order failed on some row and the other order read every row (or only it kept the rows in date order). */
  dateOrderSwapped: boolean
  /** True when the evidence below turned the structure's sign, so every direction was turned. */
  directionsTurned: boolean
  /** What settled the sign: see `SignEvidence`. */
  signEvidence: SignEvidence
  /** Set when the list prints no currency anywhere: the currency the device read from its amounts, which every row and figure then has. */
  currencyFromAmounts: Currency | undefined
}

/**
 * What settled the direction of the rows, strongest first. `columns`: debit and
 * credit columns or a D/C code column, named by the file, never turned.
 * `balance`: only one sign makes the running balance follow from row to row.
 * `wording`: rows whose words imply a direction mostly agree, or mostly disagree.
 * `counts`: a card list of eight rows or more whose debits outnumber its
 * credits more than three to one, or the other way (then it is turned).
 * `none`: the sign rests on the AI's word alone.
 */
export type SignEvidence = 'columns' | 'balance' | 'wording' | 'counts' | 'none'

type Read = { cents: number; direction: 'out' | 'in'; entry: TableAmount } | 'empty' | 'invalid'

/** Words of a line that totals or carries a balance, not a movement. */
const TOTAL_LINE = /\bTOTAL|\bSUMA\b|\bSALDO\b|\bBALANCE\b/
const DEBIT_WORDS = /DEBITO|CARGO|RETIRO|\bDEBE\b|EGRESO|SALIDA|DEBIT|WITHDRAW/
const CREDIT_WORDS = /CREDITO|ABONO|DEPOSITO|\bHABER\b|INGRESO|ENTRADA|CREDIT/
const OPENING_WORDS = /SALDO (?:ANTERIOR|INICIAL|DE APERTURA)|OPENING BALANCE|PREVIOUS BALANCE/
const CLOSING_WORDS = /SALDO (?:FINAL|ACTUAL|AL CORTE|DISPONIBLE|CONTABLE)|CLOSING BALANCE|ENDING BALANCE/

const CRC_CODE = /^(?:CRC|COL|COLON|COLONES|¢|₡)/
const USD_CODE = /^(?:USD|US\$|\$|DOL|DOLAR|DOLARES|US DOLLAR)/

/**
 * Reads every row with a structure, deterministically (contract case 3, step 3).
 * Dates are verified on all rows first: when the structure's order fails on a
 * row and the other order (day and month swapped) reads them all, or when both
 * read them all but only the other keeps them in date order, the other is used
 * and `dateOrderSwapped` says so. Rows with no amount are not movements: a
 * `Saldo anterior` line gives the opening balance, a line with only text
 * continues the description above it. Total lines inside the rows and the
 * footer's rows give `printed`, never movements. A row with an amount whose
 * date, amount or currency does not read is counted in `unparsed`, never guessed.
 * A signed list's sign is verified last (`decideSign`): by the balance
 * column, then by wording, then for a card by counts; debit and credit
 * columns and D/C codes are taken as the file names them.
 */
export function applyStructure(rows: readonly Cell[][], structure: TableStructure): Applied {
  const last = Math.min(structure.last_data_row, rows.length - 1)
  const range = rows.slice(structure.first_data_row, last + 1)
  const decimal = structure.decimal_mark

  const dated = range.filter((row) => !isBlank(row[structure.date_column]) && readAmount(row, structure) !== 'empty')
  const other: DateOrder | undefined = structure.date_order === 'dmy' ? 'mdy' : structure.date_order === 'mdy' ? 'dmy' : undefined
  const reads = (order: DateOrder) => dated.map((row) => parseDate(row[structure.date_column], order))
  const given = reads(structure.date_order)
  const swapped = other ? reads(other) : given
  const all = (dates: (string | undefined)[]) => dates.every(Boolean)
  const useOther = !!other && all(swapped) && (!all(given) || (!inDateOrder(given) && inDateOrder(swapped)))
  const dateOrder = useOther && other ? other : structure.date_order
  // A debit/credit code column says the direction, not the kind, even when the structure names it as both.
  const kindColumn = structure.amounts.some((entry) => entry.kind === 'unsigned' && entry.direction_column === structure.kind_column) ? null : structure.kind_column
  // A list that prints no currency anywhere: the answer's currency is a guess, the amounts decide (after the rows are read).
  const unprinted = !currencyPrinted(rows, structure, last)
  const currencyOf = (row: readonly Cell[], entry: TableAmount | undefined) => currencyOfRow(row, structure, entry) ?? (unprinted ? 'CRC' : undefined)

  const movements: Movement[] = []
  const unparsed: number[] = []
  const printed: PrintedFigure[] = []
  let previousRow = -1
  for (let index = structure.first_data_row; index <= last; index++) {
    const row = rows[index]
    if (!row || row.every((cell) => isBlank(cell))) continue
    const date = parseDate(row[structure.date_column], dateOrder)
    const description = clean(structure.description_columns.map((column) => cellText(row[column])).join(' '))
    const text = plain(row.map((cell) => cellText(cell)).join(' '))
    const read = readAmount(row, structure)

    if (!date && TOTAL_LINE.test(text)) {
      printed.push(...printedFigures(row, structure, movements))
      continue
    }
    if (read === 'empty') {
      const balance = structure.balance_column === null ? undefined : parseCents(row[structure.balance_column], decimal)
      const currency = currencyOf(row, structure.amounts[0])
      if (balance !== undefined && currency && movements.length === 0 && (OPENING_WORDS.test(text) || date)) {
        printed.push({ label: 'opening', currency, cents: balance })
      } else if (!date && description && movements.length > 0 && previousRow === index - 1) {
        // A description wrapped onto the next line.
        const previous = movements[movements.length - 1]
        previous.description = clean(`${previous.description} ${description}`)
        previousRow = index
      }
      continue
    }
    const currency = read === 'invalid' ? undefined : currencyOf(row, read.entry)
    if (read === 'invalid' || !date || !currency) {
      unparsed.push(index)
      continue
    }
    const movement: Movement = { row: index, date, description, cents: read.cents, currency, direction: read.direction }
    const code = kindColumn === null ? '' : cellText(row[kindColumn]).trim()
    if (code) movement.code = code
    const reference = structure.reference_column === null ? '' : cellText(row[structure.reference_column]).trim()
    if (reference) movement.reference = reference
    const card = structure.card_column === null ? '' : last4(cellText(row[structure.card_column]))
    if (card.length === 4) movement.card = card
    const balance = structure.balance_column === null ? undefined : parseCents(row[structure.balance_column], decimal)
    if (balance !== undefined) movement.balance = balance
    movements.push(movement)
    previousRow = index
  }
  for (let index = last + 1; index < rows.length; index++) printed.push(...printedFigures(rows[index], structure, movements))
  const inferred = unprinted && movements.length > 0 ? currencyFromAmounts(movements.map((movement) => movement.cents)) : undefined
  if (inferred) {
    for (const movement of movements) movement.currency = inferred
    for (const figure of printed) figure.currency = inferred
  }
  const sign = structure.amounts.every((entry) => entry.kind === 'signed') ? decideSign(movements, structure.product) : { turn: false, evidence: 'columns' as const }
  if (sign.turn) for (const movement of movements) movement.direction = movement.direction === 'out' ? 'in' : 'out'
  return {
    movements,
    unparsed,
    printed,
    dateOrder,
    dateOrderSwapped: dateOrder !== structure.date_order,
    directionsTurned: sign.turn,
    signEvidence: sign.evidence,
    currencyFromAmounts: inferred,
  }
}

/** Currency words, codes and marks, upper case without accents. */
const CURRENCY_NAMED = /\bCOLONES\b|\bCOLON\b|\bCRC\b|\bDOLARES\b|\bDOLAR\b|\bUSD\b|[₡¢$]/

/**
 * Whether a list prints its currency anywhere the device can read: a currency
 * column, one amount column per currency, a currency word or mark above the
 * rows (title and header) or below them (footer), or a mark in an amount cell.
 */
function currencyPrinted(rows: readonly Cell[][], structure: TableStructure, last: number): boolean {
  if (structure.currency_column !== null || structure.amounts.length > 1) return true
  const outside = [...rows.slice(0, structure.first_data_row), ...rows.slice(last + 1)]
  if (outside.some((row) => CURRENCY_NAMED.test(plain(row.map(cellText).join(' '))))) return true
  const entry = structure.amounts[0]
  const columns = entry.kind === 'split' ? [entry.out_column, entry.in_column] : [entry.column]
  return rows.slice(structure.first_data_row, last + 1).some((row) => columns.some((column) => CURRENCY_NAMED.test(plain(cellText(row[column])))))
}

/**
 * The currency of a list that prints none, from its amounts in cents: colón
 * amounts are rarely below a few hundred and seldom carry cents, dollar
 * amounts rarely reach the thousands and usually do. A median of the absolute
 * amounts below `DOLLARS_BELOW` is dollars, from `COLONES_FROM` colones;
 * between them, dollars when more than half the amounts have cents.
 */
export function currencyFromAmounts(cents: readonly number[]): Currency {
  const sorted = cents.map(Math.abs).sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
  if (median < DOLLARS_BELOW) return 'USD'
  if (median >= COLONES_FROM) return 'CRC'
  return sorted.filter((amount) => amount % 100 !== 0).length > sorted.length / 2 ? 'USD' : 'CRC'
}

/** In cents: 500 and 5,000 of the currency. */
const DOLLARS_BELOW = 500_00
const COLONES_FROM = 5_000_00

/** Rows of a card list needed before their counts say anything, and how far one direction must outnumber the other to say it. */
const COUNTED_ROWS = 8
const LEANING_RATIO = 3

/**
 * Whether a signed list's sign must be turned, and on what evidence: the
 * balance column first, then the wording, then (cards only) the counts. A
 * savings account may honestly have more deposits than withdrawals, so counts
 * never decide an account.
 */
function decideSign(movements: readonly Movement[], product: TableStructure['product']): { turn: boolean; evidence: SignEvidence } {
  const balance = balanceSaysTurn(movements, product)
  if (balance !== undefined) return { turn: balance, evidence: 'balance' }
  let agree = 0
  let disagree = 0
  for (const movement of movements) {
    const worded = wordedDirection(movement.description, product)
    if (worded === movement.direction) agree++
    else if (worded) disagree++
  }
  if (disagree >= 3 && disagree > 2 * agree) return { turn: true, evidence: 'wording' }
  if (agree >= 3 && agree > 2 * disagree) return { turn: false, evidence: 'wording' }
  if (product === 'credit-card' && movements.length >= COUNTED_ROWS) {
    // Counts that lean neither way prove nothing: the sign then rests on the AI's word.
    const credits = movements.filter((movement) => movement.direction === 'in').length
    const debits = movements.length - credits
    if (credits > LEANING_RATIO * debits) return { turn: true, evidence: 'counts' }
    if (debits > LEANING_RATIO * credits) return { turn: false, evidence: 'counts' }
  }
  return { turn: false, evidence: 'none' }
}

/**
 * What the balance column says of the sign: false when the rows as read make
 * each balance follow from the one before for most pairs of rows, true when
 * the turned rows do, undefined when neither does (or there is no balance, or
 * more than one currency). An account's balance rises with money in, a card's
 * with purchases; a list printed newest first is read from its end.
 */
function balanceSaysTurn(movements: readonly Movement[], product: TableStructure['product']): boolean | undefined {
  if (new Set(movements.map((movement) => movement.currency)).size !== 1) return undefined
  const rises = product === 'credit-card' ? -1 : 1
  const effect = (movement: Movement) => rises * (movement.direction === 'in' ? movement.cents : -movement.cents)
  const newestFirst = movements.length > 1 && movements[movements.length - 1].date < movements[0].date
  let pairs = 0
  let asRead = 0
  let turned = 0
  for (let index = 1; index < movements.length; index++) {
    const [before, after] = [movements[index - 1], movements[index]]
    if (before.balance === undefined || after.balance === undefined) continue
    pairs++
    const change = after.balance - before.balance
    const expected = newestFirst ? -effect(before) : effect(after)
    if (change === expected) asRead++
    else if (change === -expected) turned++
  }
  if (pairs < 2) return undefined
  if (asRead > pairs / 2) return false
  return turned > pairs / 2 ? true : undefined
}

function inDateOrder(dates: (string | undefined)[]): boolean {
  let up = true
  let down = true
  for (let index = 1; index < dates.length; index++) {
    const [a, b] = [dates[index - 1] ?? '', dates[index] ?? '']
    if (b < a) up = false
    if (b > a) down = false
  }
  return up || down
}

/**
 * The movement of a row: the first amount entry with a non-zero amount.
 * `empty` when every amount cell is blank or zero; `invalid` when one does not
 * read with the structure's decimal mark, a split row fills both columns, or a
 * direction code is unknown.
 */
function readAmount(row: readonly Cell[], structure: TableStructure): Read {
  const decimal = structure.decimal_mark
  const value = (column: number) => (isBlank(row[column]) ? 0 : parseCents(row[column], decimal))
  for (const entry of structure.amounts) {
    if (entry.kind === 'signed') {
      const cents = value(entry.column)
      if (cents === undefined) return 'invalid'
      if (cents === 0) continue
      return { cents: Math.abs(cents), direction: cents > 0 === (entry.positive === 'out') ? 'out' : 'in', entry }
    }
    if (entry.kind === 'split') {
      const out = value(entry.out_column)
      const into = value(entry.in_column)
      if (out === undefined || into === undefined || (out !== 0 && into !== 0)) return 'invalid'
      if (out === 0 && into === 0) continue
      return out !== 0 ? { cents: Math.abs(out), direction: 'out', entry } : { cents: Math.abs(into), direction: 'in', entry }
    }
    const cents = value(entry.column)
    if (cents === undefined) return 'invalid'
    if (cents === 0) continue
    const code = plain(cellText(row[entry.direction_column])).trim()
    const matches = (codes: string[]) => codes.some((candidate) => plain(candidate).trim() === code)
    if (matches(entry.out_codes)) return { cents: Math.abs(cents), direction: 'out', entry }
    if (matches(entry.in_codes)) return { cents: Math.abs(cents), direction: 'in', entry }
    return 'invalid'
  }
  return 'empty'
}

/** A currency code or symbol as printed: the structure's codes first, then the usual ones. */
function currencyOfCode(text: string, codes: TableStructure['currency_codes']): TableCurrency | undefined {
  const code = plain(text).trim()
  if (!code) return undefined
  const listed = codes.find((entry) => plain(entry.code).trim() === code)
  if (listed) return listed.currency
  return CRC_CODE.test(code) ? 'CRC' : USD_CODE.test(code) ? 'USD' : undefined
}

/**
 * A row's currency: the currency column's code when it reads (what the row
 * itself prints beats what the structure assumes), else the entry's currency,
 * else the file's, else a mark printed in the amount cell.
 */
function currencyOfRow(row: readonly Cell[], structure: TableStructure, entry: TableAmount | undefined): Currency | undefined {
  const column = structure.currency_column === null ? undefined : currencyOfCode(cellText(row[structure.currency_column]), structure.currency_codes)
  if (column) return column
  if (entry?.currency) return entry.currency
  if (structure.file_currency) return structure.file_currency
  const cell = entry ? cellText(row[entry.kind === 'split' ? entry.out_column : entry.column]) + cellText(row[entry.kind === 'split' ? entry.in_column : entry.column]) : ''
  return /₡|¢|CRC/i.test(cell) ? 'CRC' : /\$|USD/i.test(cell) ? 'USD' : undefined
}

function onlyCurrency(movements: readonly Movement[]): Currency | undefined {
  const currencies = new Set(movements.map((movement) => movement.currency))
  return currencies.size === 1 ? [...currencies][0] : undefined
}

/**
 * The figures a total line prints. Walking the row left to right, a number
 * takes its meaning from its column (a split's debit or credit column) or from
 * the nearest text before it (`Total débitos`, `Saldo final`); a number whose
 * label says neither is ignored, as is a line with no total or balance word.
 */
function printedFigures(row: readonly Cell[] | undefined, structure: TableStructure, movements: readonly Movement[]): PrintedFigure[] {
  if (!row) return []
  const text = plain(row.map((cell) => cellText(cell)).join(' '))
  if (!TOTAL_LINE.test(text)) return []
  const figures: PrintedFigure[] = []
  let label = ''
  row.forEach((cell, column) => {
    if (isBlank(cell)) return
    const cents = parseCents(cell, structure.decimal_mark)
    if (cents === undefined) {
      if (/\p{L}/u.test(cellText(cell))) label = plain(cellText(cell))
      return
    }
    const split = structure.amounts.find((entry) => entry.kind === 'split' && (entry.out_column === column || entry.in_column === column))
    const entry = split ?? structure.amounts.find((candidate) => candidate.kind !== 'split' && candidate.column === column)
    const currency = currencyOfRow(row, structure, entry) ?? onlyCurrency(movements)
    if (!currency) return
    const kind: PrintedFigure['label'] | undefined =
      split?.kind === 'split'
        ? split.out_column === column
          ? 'debits'
          : 'credits'
        : OPENING_WORDS.test(label)
          ? 'opening'
          : CLOSING_WORDS.test(label)
            ? 'closing'
            : DEBIT_WORDS.test(label)
              ? 'debits'
              : CREDIT_WORDS.test(label)
                ? 'credits'
                : undefined
    if (kind) figures.push({ label: kind, currency, cents: kind === 'debits' || kind === 'credits' ? Math.abs(cents) : cents })
  })
  return figures
}
