import type { ExtractedKind } from '../../ai/extract-contract'
import { readTableStructure, TableError, type TableReading, type TableStructure } from '../../ai/table'
import { AiReadError, type AiReadStage, BANK_NAMES, type ParsedStatement } from '../../domain/types'
import { bankOf } from '../compat/map'
import { plain } from '../fees'
import { clean, last4 } from '../text'
import { applyStructure, type Applied } from './apply'
import { type Cell, cellText } from './cells'
import { openTable } from './open'
import { buildSample, descriptionShape, guessLayout, type Layout } from './sample'
import { layoutKey, toStatements } from './statements'

export interface ReadTableOptions {
  /** Aborts the reading; the promise then rejects with the signal's reason. */
  signal?: AbortSignal
  /** Called as the reading moves on, for the page's progress line. */
  onStage?: (stage: AiReadStage) => void
  /** The structure call; the Worker's by default. Tests and the lab pass their own. */
  structure?: typeof readTableStructure
  /** Seeds the masking's random digits; random by default. */
  seed?: number
}

/** One reading of a list with one structure, and how many of its checks failed. */
export interface TableReadingResult {
  structure: TableStructure
  applied: Applied
  statements: ParsedStatement[]
  failures: number
}

/**
 * A structure the AI gave for a file of this page, kept to read the next file
 * of the same layout (contract decision 7). Only the layout is reused: what a
 * file says about itself is never taken from another file (see `reusable`).
 */
interface Remembered {
  structure: TableStructure
  /** The guessed header row (or first movement) of the file it was given for. */
  anchor: number
  /** Rows after the last movement in that file. */
  footer: number
  exampleKinds: ReadonlyMap<string, ExtractedKind>
  /** Where that file printed its account's or card's last digits, read again in each file; undefined when it printed none. */
  digits: DigitsPlace | undefined
}

/** A title row (counted from the header), a cell in it, which number in that cell, and the number's shape (`****9999`). */
interface DigitsPlace {
  row: number
  cell: number
  token: number
  shape: string
}

/** Per structure call, so a test's stub never answers for the Worker. */
const remembered = new WeakMap<typeof readTableStructure, Map<string, Remembered>>()

/**
 * Reads a list of transactions (CSV, a text export or a spreadsheet) into one
 * statement per calendar month (contract case 3). The file is opened and
 * sampled on the device; the masked sample goes to the AI for the list's
 * structure, unless a file of the same layout was read before in this page;
 * every row is then read on the device with it. When a reading leaves rows
 * unread or a control failed, the second reading is asked for and the one
 * with fewer failures kept (the first on a tie). Rejects with `AiReadError`
 * (`not-a-list`, `unreadable-file`, `too-large`, `rate-limited`,
 * `unavailable`), or with the signal's reason when aborted.
 */
export async function readTable(file: File, options: ReadTableOptions = {}): Promise<ParsedStatement[]> {
  const { signal, onStage, structure: ask = readTableStructure } = options
  onStage?.('preparing')
  const data = new Uint8Array(await file.arrayBuffer())
  signal?.throwIfAborted()
  const rows = await openTable(data, file.name)
  signal?.throwIfAborted()
  const layout = guessLayout(rows)
  if (layout.movementRows.length === 0) throw new AiReadError('not-a-list', file.name)
  const built = buildSample(rows, layout, options.seed ?? crypto.getRandomValues(new Uint32Array(1))[0])
  const printedBank = bankInTitle(rows, layout, file.name)
  const readWith = (structure: TableStructure, exampleKinds: ReadonlyMap<string, ExtractedKind> = kindsOfExamples(rows, built.exampleRows, structure)) =>
    readList(rows, structure, { fileName: file.name, printedBank, exampleKinds })

  const known = remembered.get(ask) ?? new Map<string, Remembered>()
  remembered.set(ask, known)
  const key = guessedLayoutKey(rows, layout)
  const reused = known.get(key)
  const moved = reused && moveStructure(reused, rows, layout)
  if (reused && moved) {
    const result = readWith(moved, reused.exampleKinds)
    if (result.failures === 0 && result.statements.length > 0) {
      onStage?.('checking')
      onStage?.('done')
      return result.statements
    }
  }

  const askFor = async (reading: TableReading) => readWith(await ask(built.sample, { reading, signal }))
  onStage?.('first-reading')
  const first = await call(() => askFor('first'), file.name, signal)
  onStage?.('checking')
  let best = first
  if (first.failures > 0 || first.statements.length === 0) {
    onStage?.('second-reading')
    try {
      const second = await askFor('second')
      if (second.statements.length > 0 && (first.statements.length === 0 || second.failures < first.failures)) best = second
    } catch (error) {
      // The first reading stands when the second cannot be had; an abort still aborts.
      if (signal?.aborted) throw signal.reason
      if (first.statements.length === 0) throw toReadError(error, file.name)
    }
  }
  if (best.statements.length === 0) throw new AiReadError('not-a-list', file.name)
  const lastMovement = best.applied.movements[best.applied.movements.length - 1].row
  const facts = reusable(rows, layout, best.structure)
  if (facts) {
    known.set(key, {
      structure: best.structure,
      anchor: anchorOf(layout),
      footer: rows.length - 1 - Math.max(lastMovement, best.structure.last_data_row),
      exampleKinds: kindsOfExamples(rows, built.exampleRows, best.structure),
      digits: facts.digits,
    })
  }
  onStage?.('done')
  return best.statements
}

/** Reads every row with one structure and counts the failures: rows not read and controls that differ. */
export function readList(rows: readonly Cell[][], structure: TableStructure, context: { fileName: string; printedBank?: string; exampleKinds: ReadonlyMap<string, ExtractedKind> }): TableReadingResult {
  const applied = applyStructure(rows, structure)
  const statements = toStatements(applied, { ...context, structure, layoutKey: layoutKey(rows, structure) })
  // `direction` fails on missing evidence in the file, which another reading cannot add.
  const failures = statements.reduce((sum, statement) => sum + statement.controls.filter((control) => control.label !== 'direction' && control.expected !== control.actual).length, 0)
  return { structure, applied, statements, failures }
}

/** The AI's kind for each example, by the shape of the example's description as the structure reads it. */
export function kindsOfExamples(rows: readonly Cell[][], exampleRows: readonly number[], structure: TableStructure): Map<string, ExtractedKind> {
  const kinds = new Map<string, ExtractedKind>()
  exampleRows.forEach((row, index) => {
    const kind = structure.example_kinds[index]
    const description = clean(structure.description_columns.map((column) => cellText(rows[row]?.[column])).join(' '))
    const shape = descriptionShape(description)
    if (kind && !kinds.has(shape)) kinds.set(shape, kind)
  })
  return kinds
}

/** A known bank the title rows or the file's name print, by its name in prose. */
function bankInTitle(rows: readonly Cell[][], layout: Layout, fileName: string): string | undefined {
  const titles = rows.slice(0, anchorOf(layout)).flatMap((row) => row.map(cellText))
  for (const text of [...titles, fileName.replace(/\.[^.]+$/, '')]) {
    const bank = bankOf(text)
    if (bank !== 'other') return BANK_NAMES[bank]
  }
  return undefined
}

const anchorOf = (layout: Layout) => layout.headerRow ?? layout.movementRows[0]

/**
 * What makes two files the same layout before any structure: the title rows'
 * words, with every run of digits as `#` (the account number and the dates
 * differ, their places do not; `Colones` and `Dólares` differ), and the
 * guessed header's cells or, with no header, the first movement's cell kinds.
 * Two files with one key have the same columns, the same title words (so the
 * same bank name, product and currency when the title names them) and numbers
 * in the same title places. The key does not tell their accounts apart, nor a
 * currency or bank the title does not name: see `reusable`.
 */
function guessedLayoutKey(rows: readonly Cell[][], layout: Layout): string {
  const top = anchorOf(layout)
  const title = rows.slice(0, top).map((row) => row.map((cell) => clean(cellText(cell).replace(/\d+/g, '#')).toUpperCase()).join('|')).join('/')
  if (layout.headerRow !== undefined) return `${title}/h:${rows[layout.headerRow].map((cell) => clean(cellText(cell)).toUpperCase()).join('|')}`
  const first = rows[top]
  return `${title}/c:${first.map((cell) => (typeof cell === 'number' ? 'n' : /\d/.test(cell) ? 'd' : cell ? 't' : '')).join('')}`
}

/** A number as a title prints an account or card number: digits, masked digits, dashes and single spaces, ending in a digit. */
const ACCOUNT_NUMBER = /[\dXx*•·](?:[\dXx*•·-]| (?=[\dXx*•·]))*\d/g
const numberShape = (token: string) => token.replace(/\d/g, '9').replace(/[Xx*•·]/g, '*')
const CRC_TITLE = /\bCOLONES\b|\bCRC\b|₡|¢/
const USD_TITLE = /\bDOLARES\b|\bUSD\b|\$/
const PRODUCT_WORDS: Record<TableStructure['product'], RegExp> = { 'credit-card': /\bTARJETA\b|\bCARD\b/, 'bank-account': /\bCUENTA\b|\bACCOUNT\b/ }

/**
 * Whether a structure may serve the next file of its layout. Every fact it
 * states about the file itself must be printed in the title, so that a file
 * with the same key prints it too: the product (`Tarjeta`, `Cuenta`, in the
 * title or the header), the bank's name, and a currency the file as a whole
 * is in (not one a currency column or a column per currency
 * gives). The account's or card's last digits must be found in a title cell;
 * the place is kept and read again in the next file. Undefined when a fact
 * came from elsewhere: the next file is then asked about on its own.
 */
function reusable(rows: readonly Cell[][], layout: Layout, structure: TableStructure): { digits: DigitsPlace | undefined } | undefined {
  const anchor = anchorOf(layout)
  const title = rows.slice(0, anchor)
  const text = clean(plain(title.flatMap((row) => row.map(cellText)).join(' ')))
  const header = layout.headerRow === undefined ? '' : clean(plain(rows[layout.headerRow].map(cellText).join(' ')))
  if (!PRODUCT_WORDS[structure.product].test(`${text} ${header}`)) return undefined
  if (structure.bank_name && !text.includes(clean(plain(structure.bank_name)))) return undefined
  if (structure.currency_column === null) {
    const stated = structure.amounts.flatMap((entry) => (entry.currency === null ? [structure.file_currency] : structure.amounts.length === 1 ? [entry.currency] : []))
    if (stated.some((currency) => !currency || !(currency === 'CRC' ? CRC_TITLE : USD_TITLE).test(text))) return undefined
  }
  const digits = last4(structure.account_last_digits ?? '')
  if (digits.length < 4) return { digits: undefined }
  for (let row = 0; row < title.length; row++) {
    for (let cell = 0; cell < title[row].length; cell++) {
      const tokens = cellText(title[row][cell]).match(ACCOUNT_NUMBER) ?? []
      const token = tokens.findIndex((candidate) => last4(candidate) === digits)
      if (token !== -1) return { digits: { row: row - anchor, cell, token, shape: numberShape(tokens[token]) } }
    }
  }
  return undefined
}

/**
 * A remembered structure moved to this file's rows: the same title block length
 * difference, the same number of footer rows, and this file's own last digits
 * read where the first file printed them. Undefined when that place does not
 * hold a number of the same shape, or the rows do not fit.
 */
function moveStructure(reused: Remembered, rows: readonly Cell[][], layout: Layout): TableStructure | undefined {
  const anchor = anchorOf(layout)
  let digits: string | null = null
  if (reused.digits) {
    const { row, cell, token, shape } = reused.digits
    const found = cellText(rows[anchor + row]?.[cell]).match(ACCOUNT_NUMBER)?.[token]
    if (!found || numberShape(found) !== shape) return undefined
    digits = last4(found)
  }
  const shift = anchor - reused.anchor
  const structure: TableStructure = {
    ...reused.structure,
    account_last_digits: digits,
    header_rows: reused.structure.header_rows.map((index) => index + shift),
    first_data_row: reused.structure.first_data_row + shift,
    last_data_row: rows.length - 1 - reused.footer,
  }
  return structure.first_data_row >= 0 && structure.first_data_row <= structure.last_data_row ? structure : undefined
}

async function call<T>(run: () => Promise<T>, fileName: string, signal: AbortSignal | undefined): Promise<T> {
  try {
    return await run()
  } catch (error) {
    if (signal?.aborted) throw signal.reason
    throw toReadError(error, fileName)
  }
}

function toReadError(error: unknown, fileName: string): unknown {
  if (error instanceof TableError) return new AiReadError(error.code, fileName)
  return error instanceof AiReadError || (error instanceof DOMException && error.name === 'AbortError') ? error : new AiReadError('unavailable', fileName)
}
