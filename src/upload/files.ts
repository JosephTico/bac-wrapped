/**
 * The list of files on the upload page. Each file is read as soon as it is
 * added: on the device when a parser knows its bank, and with AI otherwise.
 * This module is the list's state and what the page says about it.
 */

import type { AiReadErrorCode, AiReadStage, CompatWay, ParsedStatement, StatementErrorCode } from '../domain/types'

export type FileError =
  | 'unrecognized'
  | 'password'
  | 'unreadable'
  | 'duplicate'
  /** Read with AI: nothing in the file is a statement. */
  | 'not-a-statement'
  /** Too large, too many pages, or too many movements, for one reading with AI. */
  | 'too-large'
  | 'too-many-pages'
  | 'too-long'
  /** An image the browser cannot open. */
  | 'bad-image'
  /** A CSV or spreadsheet that holds no list of transactions. */
  | 'not-a-list'
  /** A CSV or spreadsheet the browser cannot open. */
  | 'bad-file'

/** Why a file goes to the AI: no parser for its bank, a PDF with no text, an image file, or a list of transactions (CSV or Excel). */
export type CompatReason = 'unknown-bank' | 'scan' | 'image' | 'list'

/** A failed reading with AI that may pass on another try. */
export type AiRetry = 'rate-limited' | 'unavailable'

/** Why a file is read with AI, and what of it travels: its masked text, images, or a list's masked sample. */
export interface Compat {
  reason: CompatReason
  way: CompatWay
}

export interface FileEntry {
  id: number
  name: string
  /** Position in the batch it was added with, for the entrance stagger. */
  order: number
  /**
   * `ai-reading`: no parser reads it, so it goes to the AI; it waits its turn (no `stage` yet) or is being read.
   * `ai-retry`: that reading failed in a way worth trying again, which the person asks for.
   */
  status: 'queued' | 'reading' | 'ai-reading' | 'ai-retry' | 'read' | 'error'
  /**
   * Set once parsed: the statements this file adds, usually one (a consolidated PDF holds several).
   * A file that adds none is a duplicate, and keeps all of its own so it can take over when the original is removed.
   */
  statements?: ParsedStatement[]
  /**
   * A list of transactions that is read: its statements as the merge leaves them next to everything else
   * loaded, which is what the page shows (`settleLists`). `statements` stays as read, for the merge itself.
   */
  settled?: ParsedStatement[]
  error?: FileError
  /** Set on a file that went to the AI, whatever came of it. */
  compat?: Compat
  /** `ai-retry`: what failed. */
  retry?: AiRetry
  /** `ai-reading`: how far the reading is. */
  stage?: AiReadStage
}

export type FilesEvent =
  | { type: 'add'; files: { id: number; name: string }[] }
  | { type: 'reading'; id: number }
  | { type: 'read'; id: number; statements: ParsedStatement[] }
  | { type: 'failed'; id: number; error: Exclude<FileError, 'duplicate'> }
  /** `compat` comes with the first one, when the parsers refuse the file. */
  | { type: 'ai-reading'; id: number; stage?: AiReadStage; compat?: Compat }
  | { type: 'ai-failed'; id: number; error: AiReadErrorCode }
  | { type: 'remove'; id: number }
  | { type: 'clear' }

export const FILE_ERROR_MESSAGES: Record<FileError, string> = {
  unrecognized: 'No es un estado de cuenta que podamos leer.',
  password: 'Tiene contraseña.',
  unreadable: 'No se pudo leer.',
  duplicate: 'Ya lo agregaste.',
  'not-a-statement': 'No parece un estado de cuenta.',
  'too-large': 'Es muy grande para leerlo con IA.',
  'too-many-pages': 'Tiene demasiadas páginas para leerlo con IA.',
  'too-long': 'Tiene demasiados movimientos para leerlo con IA.',
  'bad-image': 'No se pudo abrir la imagen. Usá JPG, PNG o WebP.',
  'not-a-list': 'No parece una lista de transacciones.',
  'bad-file': 'No se pudo abrir el archivo. Probá exportarlo otra vez como CSV.',
}

/** What a parser's refusal means for the list: the file goes to the AI when it can be read that way, or it failed. */
export function eventForRefusal(id: number, code: StatementErrorCode, compat: CompatWay | undefined): FilesEvent {
  if (compat) return { type: 'ai-reading', id, compat: { way: compat, reason: COMPAT_REASONS[code] ?? 'unknown-bank' } }
  return { type: 'failed', id, error: code === 'password-protected' ? 'password' : code === 'no-text' ? 'unreadable' : 'unrecognized' }
}

const COMPAT_REASONS: Partial<Record<StatementErrorCode, CompatReason>> = { image: 'image', 'no-text': 'scan', table: 'list' }

/** A reading with AI that failed: worth another try, or final. */
const AI_FAILURES: Record<AiReadErrorCode, { retry: AiRetry } | { error: FileError }> = {
  'rate-limited': { retry: 'rate-limited' },
  unavailable: { retry: 'unavailable' },
  'not-a-statement': { error: 'not-a-statement' },
  'too-large': { error: 'too-large' },
  'too-many-pages': { error: 'too-many-pages' },
  'unreadable-image': { error: 'bad-image' },
  'password-protected': { error: 'password' },
  'too-long': { error: 'too-long' },
  'not-a-list': { error: 'not-a-list' },
  'unreadable-file': { error: 'bad-file' },
}

/**
 * Two files with the same key hold the same statement, whatever their names.
 *
 * For a list of transactions the key carries the month's movements too. Different lists honestly share kind,
 * month and account: a card exported once in colones and once in dollars, accounts whose files print no
 * digits, two exports that overlap. Only the same movements again are a copy.
 */
export function statementKey(statement: ParsedStatement): string {
  const key = [statement.kind, statement.statementDate, ...statement.accounts.map((account) => account.id).sort()]
  if (statement.source === 'table') {
    const rows = statement.transactions.map((row) => `${row.date} ${row.currency} ${row.direction} ${Math.round(row.amount * 100)}`)
    key.push('list', ...rows.sort())
  }
  return key.join('|')
}

/**
 * What a file adds to what is loaded; the keys of what it adds join `seen`.
 * A statement document adds the statements not loaded yet. A list adds all of its months, unless every one
 * is loaded already (the same file again): what two lists share is settled by the merge, movement by movement.
 */
function added(statements: readonly ParsedStatement[], seen: Set<string>): ParsedStatement[] {
  if (!statements.some((statement) => statement.source === 'table')) return unseen(statements, seen)
  const keys = statements.map(statementKey)
  if (keys.every((key) => seen.has(key))) return []
  for (const key of keys) seen.add(key)
  return [...statements]
}

export function filesReducer(entries: FileEntry[], event: FilesEvent): FileEntry[] {
  switch (event.type) {
    case 'add':
      return [...entries, ...event.files.map((file, order): FileEntry => ({ ...file, order, status: 'queued' }))]
    case 'reading':
      return patch(entries, event.id, { status: 'reading' })
    case 'read': {
      const settled = { stage: undefined, retry: undefined }
      if (event.statements.length === 0) return patch(entries, event.id, { ...settled, status: 'error', error: 'unrecognized' })
      const fresh = added(event.statements, readKeys(entries))
      return patch(
        entries,
        event.id,
        fresh.length > 0
          ? { ...settled, status: 'read', error: undefined, statements: fresh }
          : { ...settled, status: 'error', error: 'duplicate', statements: event.statements },
      )
    }
    case 'failed':
      return patch(entries, event.id, { status: 'error', error: event.error })
    case 'ai-reading':
      return patch(entries, event.id, { status: 'ai-reading', stage: event.stage, retry: undefined, ...(event.compat && { compat: event.compat }) })
    case 'ai-failed': {
      const failure = AI_FAILURES[event.error]
      return patch(
        entries,
        event.id,
        'retry' in failure ? { status: 'ai-retry', stage: undefined, retry: failure.retry } : { status: 'error', stage: undefined, error: failure.error },
      )
    }
    case 'remove': {
      const kept = entries.filter((entry) => entry.id !== event.id)
      if (kept.length === entries.length) return entries
      // A duplicate of a removed statement becomes the statement.
      const read = readKeys(kept)
      return kept.map((entry) => {
        if (entry.error !== 'duplicate' || !entry.statements) return entry
        const fresh = added(entry.statements, read)
        return fresh.length > 0 ? { ...entry, status: 'read', error: undefined, statements: fresh } : entry
      })
    }
    case 'clear':
      return entries.length === 0 ? entries : []
  }
}

function patch(entries: FileEntry[], id: number, change: Partial<FileEntry>): FileEntry[] {
  const index = entries.findIndex((entry) => entry.id === id)
  return index === -1 ? entries : entries.with(index, { ...entries[index], ...change })
}

const readKeys = (entries: readonly FileEntry[]) =>
  new Set(entries.flatMap((entry) => (entry.status === 'read' ? entry.statements!.map(statementKey) : [])))

/** The statements whose key is not in `seen` yet; their keys are added to it. */
function unseen(statements: readonly ParsedStatement[], seen: Set<string>): ParsedStatement[] {
  return statements.filter((statement) => {
    const key = statementKey(statement)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function readStatements(entries: readonly FileEntry[]): ParsedStatement[] {
  return entries.flatMap((entry) => (entry.status === 'read' ? entry.statements! : []))
}

/**
 * A printed total differs from what was read (the parser's `failedControls` rule): the statement is kept, with a caution.
 * The `direction` control is not about missing rows, and has its own caution.
 */
export function mayMissMovements(statement: Pick<ParsedStatement, 'controls'>): boolean {
  return statement.controls.some((control) => control.label !== 'direction' && control.expected !== control.actual)
}

export const MISSING_MOVEMENTS_NOTE = 'Puede que falten movimientos.'

/**
 * A list with one signed amount column, where nothing in the file confirms
 * which sign is spending and which is income: the rows are all there, and
 * what the person should look at is whether they came out the right way round.
 */
export function directionUnconfirmed(statement: Pick<ParsedStatement, 'controls'>): boolean {
  return statement.controls.some((control) => control.label === 'direction' && control.expected !== control.actual)
}

export const DIRECTION_NOTE = 'Revisá que gastos e ingresos no hayan quedado al revés.'

export const fromList = (entry: FileEntry) => entry.status === 'read' && entry.statements!.some((statement) => statement.source === 'table')

/**
 * The statements that may miss movements, one caution each. A list of transactions is left out:
 * it covers many months, and is cautioned once, as a file (`listCautions`).
 */
export function statementCautions(entries: readonly FileEntry[]): { entry: FileEntry; statement: ParsedStatement }[] {
  return entries.flatMap((entry) =>
    entry.status === 'read' && !fromList(entry) ? entry.statements!.filter(mayMissMovements).map((statement) => ({ entry, statement })) : [],
  )
}

/** What a list of transactions needs looked at, said once for the file whatever the months it covers. Empty for any other file. */
export function listCautions(entry: FileEntry): string[] {
  if (!fromList(entry)) return []
  const statements = shownStatements(entry)
  const notes: string[] = []
  if (statements.some(directionUnconfirmed)) notes.push(DIRECTION_NOTE)
  if (statements.some(mayMissMovements)) notes.push(MISSING_MOVEMENTS_NOTE)
  return notes
}

/** The parser's rule for what lists add next to everything else loaded (`oneSourcePerDay`), handed in so the first paint does not carry it. */
export type SettleLists = (statements: readonly ParsedStatement[]) => ParsedStatement[]

/** Rides on a list statement's file name through the settling, so each month comes back to the file it came from. */
const ENTRY_MARK = '\u0000'

/**
 * Sets, on every list that is read, its statements as the merge leaves them (`settled`): the accounts
 * told apart and named, the movements another file already holds taken out, the months left empty gone.
 * Statement documents are not touched. Without a list loaded, nothing changes.
 */
export function settleLists(entries: FileEntry[], settle: SettleLists): FileEntry[] {
  const lists = entries.filter(fromList)
  if (lists.length === 0) return entries
  const loaded = entries.flatMap((entry) => {
    if (entry.status !== 'read') return []
    return fromList(entry) ? entry.statements!.map((statement) => ({ ...statement, fileName: `${statement.fileName}${ENTRY_MARK}${entry.id}` })) : entry.statements!
  })
  const settled = new Map<number, ParsedStatement[]>(lists.map((entry) => [entry.id, []]))
  for (const statement of settle(loaded)) {
    const mark = statement.fileName.lastIndexOf(ENTRY_MARK)
    if (mark === -1) continue
    settled.get(Number(statement.fileName.slice(mark + 1)))?.push({ ...statement, fileName: statement.fileName.slice(0, mark) })
  }
  return entries.map((entry) => (settled.has(entry.id) ? { ...entry, settled: settled.get(entry.id) } : entry))
}

/** What the page shows of a file that is read: a list as the merge leaves it, anything else as it was read. */
export function shownStatements(entry: FileEntry): ParsedStatement[] {
  return entry.settled ?? entry.statements!
}

/** A list that is read and adds nothing: other files loaded already hold every one of its movements. It is no error. */
export function coveredElsewhere(entry: FileEntry): boolean {
  return fromList(entry) && entry.settled?.length === 0
}

export const COVERED_NOTE = 'Sus movimientos ya están en otros archivos.'

/** Nothing is on its way: every file is read, failed, or waiting for the person to ask for another try. */
export function isSettled(entries: readonly FileEntry[]): boolean {
  return entries.every((entry) => entry.status === 'read' || entry.status === 'error' || entry.status === 'ai-retry')
}

/** Files being read or already read, for the progress of the reading phase. A failed one is neither. */
export function readingProgress(entries: readonly FileEntry[]): { done: number; total: number } {
  let done = 0
  let total = 0
  for (const entry of entries) {
    if (entry.status === 'error' || entry.status === 'ai-retry') continue
    total++
    if (entry.status === 'read') done++
  }
  return { done, total }
}

/** A statement read with AI is loaded. While one is, personalisation with AI stays on. */
export function hasAiRead(entries: readonly FileEntry[]): boolean {
  return entries.some((entry) => entry.status === 'read' && entry.compat !== undefined)
}

/**
 * A PDF that holds several statements, some of which could not be read: how many were, of how many.
 * Null for any other file. The statements that were read are kept.
 */
export function partlyRead(entry: FileEntry): { read: number; parts: number } | null {
  const merged = entry.status === 'read' ? entry.statements![0]?.mergedFile : undefined
  return merged && merged.unread > 0 ? { read: merged.parts - merged.unread, parts: merged.parts } : null
}

/** `Se leyeron 3 de sus 5 estados de cuenta.` */
export const partlyReadNote = ({ read, parts }: { read: number; parts: number }) =>
  `${read === 1 ? 'Se leyó 1' : `Se leyeron ${read}`} de sus ${parts} estados de cuenta.`
