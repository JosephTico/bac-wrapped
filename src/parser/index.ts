import { StatementError } from '../domain/types'
import type { Account, BankId, ControlTotal, ParsedStatement, StatementSet, Transaction } from '../domain/types'
import { oneSourcePerDay } from './sources'
import { extractLines } from './extract'
import type { TextLine } from './extract'
import type { StatementFormat } from './format'
import { FORMATS } from './registry'
import { holdsMovements, splitStatements } from './split'
import { isTableFile } from './table/detect'

export { excludeCardholders, listCardholders } from './cardholders'
export { SUPPORTED_BANKS } from './registry'
export { readWithAi } from './compat/read'

/** Controls whose printed total differs from what was read: a statement with any is not reconciled and must say so. */
export function failedControls(statement: ParsedStatement): ControlTotal[] {
  return statement.controls.filter((control) => control.expected !== control.actual)
}

export interface ParseOptions {
  /**
   * Banks whose parsers stand down, so their files go to compatibility mode.
   * Defaults to `?compat=<bankId>[,<bankId>]` in development and to none in production.
   */
  standDown?: readonly BankId[]
}

/** DEV only: `?compat=davivienda` makes that bank's parser stand down. */
function standDownFromUrl(): BankId[] {
  if (!import.meta.env.DEV || typeof location === 'undefined') return []
  return (new URLSearchParams(location.search).get('compat') ?? '').split(',').filter(Boolean) as BankId[]
}

/** Fewer characters than this in the whole text layer: a scan with stray text (a page number, a stamp). */
const MIN_TEXT = 200

/**
 * Reads one statement PDF of any supported bank: the first format in the
 * registry that recognises the text parses it. A consolidated PDF (a card and
 * accounts in one file) yields one statement per product family. A PDF in
 * which several statements were merged is split at each statement's first
 * page and every part is read on its own; its statements carry `mergedFile`,
 * which counts the parts no format read. Rejects with `StatementError`; when
 * the file can still be read with AI the error's `compat` says by which way
 * (an unknown layout or a merged file of which no part was read: `text`; a
 * scan or an image file: `images`; a list of transactions: `table`).
 */
export async function parseStatementFile(file: File, options: ParseOptions = {}): Promise<ParsedStatement[]> {
  const data = await file.arrayBuffer()
  if (imageMime(data)) throw new StatementError('image', file.name, 'images')
  if (isTableFile(file, data)) throw new StatementError('table', file.name, 'table')
  if (!startsWithPdfMagic(data)) throw new StatementError('not-pdf', file.name)

  let lines: TextLine[]
  try {
    lines = await extractLines(data)
  } catch (error) {
    const name = error instanceof Error ? error.name : ''
    throw new StatementError(name === 'PasswordException' ? 'password-protected' : 'not-pdf', file.name)
  }
  if (lines.reduce((sum, line) => sum + line.text.length, 0) < MIN_TEXT) throw new StatementError('no-text', file.name, 'images')

  const standDown = options.standDown ?? standDownFromUrl()
  return readStatementLines(lines, file.name, FORMATS.filter((candidate) => !standDown.includes(candidate.bank)))
}

/**
 * The statements in a PDF's lines: the whole file by the first format that
 * recognises it or, when several statements were merged in it, each part on
 * its own (see `parseStatementFile`). Rejects with `StatementError`.
 */
export function readStatementLines(lines: TextLine[], fileName: string, formats: readonly StatementFormat[] = FORMATS): ParsedStatement[] {
  const parts = splitStatements(lines, formats)
  if (!parts) return readDocument(lines, fileName, formats)

  /** Per part: its statements, or `unread` when it holds movements no format read; null for a cover or advertisement. */
  const read = parts.map((part): ParsedStatement[] | 'unread' | null => {
    // Pages before the first statement: a cover sheet passes; the tail of a
    // statement whose first page is missing or out of order is not read, since
    // a statement without its first page can lack a whole card and still reconcile.
    if (!part.format) return holdsMovements(part.lines) ? 'unread' : null
    try {
      return readDocument(part.lines, fileName, formats)
    } catch {
      return 'unread'
    }
  })
  const counted = read.filter((result) => result !== null)
  const mergedFile = { parts: counted.length, unread: counted.filter((result) => result === 'unread').length }
  const statements = counted.flatMap((result, index) => {
    if (result === 'unread') return []
    // An unread part right before or after may hold a page of this statement.
    const beside = [counted[index - 1], counted[index + 1]].filter((neighbour) => neighbour === 'unread').length
    return result.map((statement) => {
      if (beside === 0) return { ...statement, mergedFile }
      const pages: ControlTotal = { accountId: statement.accounts[0].id, label: 'pages', currency: 'CRC', expected: 0, actual: beside }
      return { ...statement, mergedFile, controls: [...statement.controls, pages] }
    })
  })
  if (statements.length === 0) throw new StatementError('unrecognized', fileName, 'text')
  return statements
}

/** The statements of one document (a whole file, or one part of a merged file), by the first format that recognises it. */
function readDocument(lines: TextLine[], fileName: string, formats: readonly StatementFormat[]): ParsedStatement[] {
  const format = formats.find((candidate) => candidate.detect(lines))
  if (!format) throw new StatementError('unrecognized', fileName, 'text')
  try {
    const statements = format.parse(lines, fileName)
    if (statements.length === 0 || statements.some((statement) => statement.accounts.length === 0)) {
      throw new StatementError('unrecognized', fileName, 'text')
    }
    return statements
  } catch (error) {
    if (error instanceof StatementError) throw error
    throw new StatementError('unrecognized', fileName, 'text')
  }
}

/** The image type of a JPEG, PNG or WebP file, by its first bytes. */
export function imageMime(data: ArrayBuffer): 'image/jpeg' | 'image/png' | 'image/webp' | undefined {
  const bytes = new Uint8Array(data, 0, Math.min(12, data.byteLength))
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to))
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes[0] === 0x89 && ascii(1, 4) === 'PNG') return 'image/png'
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp'
  return undefined
}

/** PDF readers accept the `%PDF-` header anywhere in the first 1024 bytes. */
function startsWithPdfMagic(data: ArrayBuffer): boolean {
  const head = new TextDecoder('latin1').decode(new Uint8Array(data, 0, Math.min(1024, data.byteLength)))
  return head.includes('%PDF-')
}

const lastFour = (statement: ParsedStatement) => new Set(statement.accounts.map((account) => account.id.replace(/\D/g, '').slice(-4)).filter(Boolean))

/** Two readings of one statement under different ids: same bank, product and cut, and the same file or a shared last four digits. */
function sameStatement(a: ParsedStatement, b: ParsedStatement): boolean {
  if (a.bank !== b.bank || a.kind !== b.kind || a.statementDate !== b.statementDate) return false
  if (a.fileName === b.fileName) return true
  const digits = lastFour(b)
  return [...lastFour(a)].some((value) => digits.has(value))
}

/**
 * Drops statements loaded twice (the copy with fewer failed controls stays,
 * the first on a tie; a statement read with AI also counts as a copy of one a
 * parser or an earlier AI reading gave), keeps one source per account and day
 * when lists of transactions are loaded (`oneSourcePerDay`), unions accounts
 * (later statements win, so a card keeps its newest label) and returns every
 * transaction sorted by date with ids unique across the set.
 */
export function mergeStatements(statements: ParsedStatement[]): StatementSet {
  const copyKey = (statement: ParsedStatement) => [statement.kind, statement.statementDate, ...statement.accounts.map((account) => account.id).sort()].join('|')
  /** Per statement, the copy that stays: a copy that reconciles beats one next to an unread part of a merged file. */
  const best = new Map<string, ParsedStatement>()
  for (const statement of statements) {
    // A list's months are settled day by day, below.
    if (statement.source === 'table') continue
    const key = copyKey(statement)
    const kept = best.get(key)
    if (!kept || failedControls(statement).length < failedControls(kept).length) best.set(key, statement)
  }
  const taken = new Set<string>()
  const exact = statements.filter((statement) => {
    if (statement.source === 'table') return true
    const key = copyKey(statement)
    if (best.get(key) !== statement || taken.has(key)) return false
    taken.add(key)
    return true
  })
  const parsed = exact.filter((statement) => !statement.readWithAi)
  const read = exact.filter(
    (statement, index) =>
      !statement.readWithAi ||
      statement.source === 'table' ||
      ![...parsed, ...exact.slice(0, index).filter((other) => other.readWithAi && other.source !== 'table')].some((other) => sameStatement(statement, other)),
  )
  const unique = read.some((statement) => statement.source === 'table') ? oneSourcePerDay(read) : read

  const accounts = new Map<string, Account>()
  for (const statement of [...unique].sort((a, b) => a.statementDate.localeCompare(b.statementDate))) {
    for (const account of statement.accounts) accounts.set(account.id, { ...accounts.get(account.id), ...account })
  }

  const transactions: Transaction[] = unique
    .flatMap((statement, index) => statement.transactions.map((transaction) => ({ ...transaction, id: `s${index}-${transaction.id}` })))
    .sort((a, b) => a.date.localeCompare(b.date))

  return { statements: unique, accounts: [...accounts.values()], transactions }
}
