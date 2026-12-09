/**
 * The list of PDFs on the upload page. Each file is read as soon as it is
 * added; this module is the list's state and what the page says about it.
 */

import type { ParsedStatement } from '../domain/types'

export type FileError = 'unrecognized' | 'password' | 'unreadable' | 'duplicate'

export interface FileEntry {
  id: number
  name: string
  /** Position in the batch it was added with, for the entrance stagger. */
  order: number
  status: 'queued' | 'reading' | 'read' | 'error'
  /**
   * Set once parsed: the statements this file adds, usually one (a consolidated PDF holds several).
   * A file that adds none is a duplicate, and keeps all of its own so it can take over when the original is removed.
   */
  statements?: ParsedStatement[]
  error?: FileError
}

export type FilesEvent =
  | { type: 'add'; files: { id: number; name: string }[] }
  | { type: 'reading'; id: number }
  | { type: 'read'; id: number; statements: ParsedStatement[] }
  | { type: 'failed'; id: number; error: Exclude<FileError, 'duplicate'> }
  | { type: 'remove'; id: number }
  | { type: 'clear' }

export const FILE_ERROR_MESSAGES: Record<FileError, string> = {
  unrecognized: 'No es un estado de cuenta que podamos leer.',
  password: 'Tiene contraseña.',
  unreadable: 'No se pudo leer.',
  duplicate: 'Ya lo agregaste.',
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
      if (event.statements.length === 0) return patch(entries, event.id, { status: 'error', error: 'unrecognized' })
      const fresh = unseen(event.statements, readKeys(entries))
      return patch(
        entries,
        event.id,
        fresh.length > 0
          ? { status: 'read', error: undefined, statements: fresh }
          : { status: 'error', error: 'duplicate', statements: event.statements },
      )
    }
    case 'failed':
      return patch(entries, event.id, { status: 'error', error: event.error })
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

export function isSettled(entries: readonly FileEntry[]): boolean {
  return entries.every((entry) => entry.status === 'read' || entry.status === 'error')
}

/** Files being read or already read, for the progress of the reading phase. */
export function readingProgress(entries: readonly FileEntry[]): { done: number; total: number } {
  let done = 0
  let total = 0
  for (const entry of entries) {
    if (entry.status === 'error') continue
    total++
    if (entry.status === 'read') done++
  }
  return { done, total }
}
