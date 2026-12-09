import { useState } from 'react'
import { StatementError, type ParsedStatement } from '../domain/types'
import { filesReducer, isSettled, readStatements, type FileEntry, type FileError, type FilesEvent } from './files'

/** Files parsed at once; each holds a pdf.js document in memory. */
const CONCURRENCY = 3

function failureOf(error: unknown): Exclude<FileError, 'duplicate'> {
  if (!(error instanceof StatementError)) {
    console.error(error)
    return 'unreadable'
  }
  if (error.code === 'password-protected') return 'password'
  // A scan has no text to read; anything else that opened is simply not a statement.
  return error.code === 'no-text' ? 'unreadable' : 'unrecognized'
}

/** Starts fetching the parser (pdf.js included) ahead of the first file. */
export function preloadParser(): void {
  // Code-split on purpose: pdf.js must not load with the upload page.
  void import('../app/pipeline')
}

export interface StatementFiles {
  entries: FileEntry[]
  add(files: Iterable<File>): void
  remove(id: number): void
  clear(): void
  /** The statements read, once no file is still queued or being read. */
  settled(): Promise<ParsedStatement[]>
}

/** Reads every file as soon as it is added, three at a time, and publishes the list after each change. */
class StatementQueue {
  /** The list as of the last event, ahead of React's next render. */
  private entries: FileEntry[] = []
  private readonly pending: { id: number; file: File }[] = []
  private readonly waiting: (() => void)[] = []
  private reading = 0
  private nextId = 0
  private readonly publish: (entries: FileEntry[]) => void

  constructor(publish: (entries: FileEntry[]) => void) {
    this.publish = publish
  }

  add = (files: Iterable<File>): void => {
    const added = Array.from(files, (file) => ({ id: this.nextId++, file }))
    if (added.length === 0) return
    this.apply({ type: 'add', files: added.map(({ id, file }) => ({ id, name: file.name })) })
    this.pending.push(...added)
    this.pump()
  }

  remove = (id: number): void => {
    const index = this.pending.findIndex((job) => job.id === id)
    if (index !== -1) this.pending.splice(index, 1)
    this.apply({ type: 'remove', id })
  }

  clear = (): void => {
    this.pending.length = 0
    this.apply({ type: 'clear' })
  }

  settled = async (): Promise<ParsedStatement[]> => {
    if (!isSettled(this.entries)) await new Promise<void>((resolve) => this.waiting.push(resolve))
    return readStatements(this.entries)
  }

  private apply(event: FilesEvent): void {
    this.entries = filesReducer(this.entries, event)
    this.publish(this.entries)
    if (isSettled(this.entries)) for (const resolve of this.waiting.splice(0)) resolve()
  }

  private pump(): void {
    while (this.reading < CONCURRENCY && this.pending.length > 0) {
      const { id, file } = this.pending.shift()!
      this.reading++
      this.apply({ type: 'reading', id })
      // Code-split on purpose: pdf.js must not load with the upload page.
      import('../app/pipeline')
        .then(({ parseStatementFile }) => parseStatementFile(file))
        .then(
          (statements) => this.apply({ type: 'read', id, statements }),
          (error: unknown) => this.apply({ type: 'failed', id, error: failureOf(error) }),
        )
        .finally(() => {
          this.reading--
          this.pump()
        })
    }
  }
}

/** The upload page's file list. */
export function useStatementFiles(): StatementFiles {
  const [entries, setEntries] = useState<FileEntry[]>([])
  const [queue] = useState(() => new StatementQueue(setEntries))
  return { entries, add: queue.add, remove: queue.remove, clear: queue.clear, settled: queue.settled }
}
