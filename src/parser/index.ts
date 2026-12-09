import { StatementError } from '../domain/types'
import type { Account, BankId, ControlTotal, ParsedStatement, StatementSet, Transaction } from '../domain/types'
import { extractLines } from './extract'
import type { TextLine } from './extract'
import { FORMATS } from './registry'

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
 * accounts in one file) yields one statement per product family. Rejects with
 * `StatementError`; when the file can still be read with AI the error's
 * `compat` says by which way (an unknown layout: `text`; a scan or an image
 * file: `images`).
 */
export async function parseStatementFile(file: File, options: ParseOptions = {}): Promise<ParsedStatement[]> {
  const data = await file.arrayBuffer()
  if (imageMime(data)) throw new StatementError('image', file.name, 'images')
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
  const format = FORMATS.find((candidate) => !standDown.includes(candidate.bank) && candidate.detect(lines))
  if (!format) throw new StatementError('unrecognized', file.name, 'text')
  try {
    const statements = format.parse(lines, file.name)
    if (statements.length === 0 || statements.some((statement) => statement.accounts.length === 0)) {
      throw new StatementError('unrecognized', file.name, 'text')
    }
    return statements
  } catch (error) {
    if (error instanceof StatementError) throw error
    throw new StatementError('unrecognized', file.name, 'text')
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
 * Drops statements loaded twice (a statement read with AI also counts as a
 * copy of one a parser or an earlier AI reading gave), unions accounts (later
 * statements win, so a card keeps its newest label) and returns every
 * transaction sorted by date with ids unique across the set.
 */
export function mergeStatements(statements: ParsedStatement[]): StatementSet {
  const seen = new Set<string>()
  const exact = statements.filter((statement) => {
    const key = [statement.kind, statement.statementDate, ...statement.accounts.map((account) => account.id).sort()].join('|')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const parsed = exact.filter((statement) => !statement.readWithAi)
  const unique = exact.filter(
    (statement, index) =>
      !statement.readWithAi || ![...parsed, ...exact.slice(0, index).filter((other) => other.readWithAi)].some((other) => sameStatement(statement, other)),
  )

  const accounts = new Map<string, Account>()
  for (const statement of [...unique].sort((a, b) => a.statementDate.localeCompare(b.statementDate))) {
    for (const account of statement.accounts) accounts.set(account.id, { ...accounts.get(account.id), ...account })
  }

  const transactions: Transaction[] = unique
    .flatMap((statement, index) => statement.transactions.map((transaction) => ({ ...transaction, id: `s${index}-${transaction.id}` })))
    .sort((a, b) => a.date.localeCompare(b.date))

  return { statements: unique, accounts: [...accounts.values()], transactions }
}
