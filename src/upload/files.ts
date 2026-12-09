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

/** Why a file goes to the AI: no parser for its bank, a PDF with no text, or an image file. */
export type CompatReason = 'unknown-bank' | 'scan' | 'image'

/** A failed reading with AI that may pass on another try. */
export type AiRetry = 'rate-limited' | 'unavailable'

/** Why a file is read with AI, and what of it travels: its masked text, or images. */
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
}

/** What a parser's refusal means for the list: the file goes to the AI when it can be read that way, or it failed. */
export function eventForRefusal(id: number, code: StatementErrorCode, compat: CompatWay | undefined): FilesEvent {
  if (compat) {
    return { type: 'ai-reading', id, compat: { way: compat, reason: code === 'image' ? 'image' : code === 'no-text' ? 'scan' : 'unknown-bank' } }
  }
  return { type: 'failed', id, error: code === 'password-protected' ? 'password' : code === 'no-text' ? 'unreadable' : 'unrecognized' }
}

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
}

/** Two PDFs with the same key are the same statement, whatever their file names. */
export function statementKey(statement: ParsedStatement): string {
  return [statement.kind, statement.statementDate, ...statement.accounts.map((account) => account.id).sort()].join('|')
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
      const fresh = unseen(event.statements, readKeys(entries))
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
        const fresh = unseen(entry.statements, read)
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

/** A printed total differs from what was read (the parser's `failedControls` rule): the statement is kept, with a caution. */
export function mayMissMovements(statement: Pick<ParsedStatement, 'controls'>): boolean {
  return statement.controls.some((control) => control.expected !== control.actual)
}

export const MISSING_MOVEMENTS_NOTE = 'Puede que falten movimientos.'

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
