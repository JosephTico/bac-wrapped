import { useState } from 'react'
import { AiReadError, StatementError, type ParsedStatement } from '../domain/types'
import { eventForRefusal, filesReducer, isSettled, readStatements, settleLists, type FileEntry, type FilesEvent, type SettleLists } from './files'

/** Files parsed at once; each holds a pdf.js document in memory. */
const CONCURRENCY = 3

/** Readings with AI in flight at once: a year of one bank should not go one by one, and the Worker allows 40 requests a minute per address. */
const AI_CONCURRENCY = 4

/** Starts fetching the parser (pdf.js included) ahead of the first file. */
export function preloadParser(): void {
  // Code-split on purpose: pdf.js must not load with the upload page.
  void import('../app/pipeline')
}

export interface StatementFiles {
  entries: FileEntry[]
  add(files: Iterable<File>): void
  /** Removes a file. One that is being read with AI stops being read: nothing more is sent for it. */
  remove(id: number): void
  clear(): void
  /** Reads again, with AI, a file whose reading failed for a passing reason. */
  retryWithAi(id: number): void
  /** The statements read, once no file is still queued or being read. */
  settled(): Promise<ParsedStatement[]>
}

/**
 * Reads every file as soon as it is added, three at a time, and publishes the
 * list after each change. A file no parser reads goes to the AI, four at a
 * time, and is kept so a failed reading can be tried again.
 */
class StatementQueue {
  /** The list as of the last event, ahead of React's next render. */
  private entries: FileEntry[] = []
  private readonly pending: { id: number; file: File }[] = []
  private readonly waiting: (() => void)[] = []
  private reading = 0
  private nextId = 0
  /** The files that wait for the AI or are with it. */
  private readonly kept = new Map<number, File>()
  private readonly aiQueue: number[] = []
  /** The readings with AI under way, each with the means to stop it. */
  private readonly aiReading = new Map<number, AbortController>()
  /** The parser's rule for lists, set when the first one is read: it arrives with the code that reads them. */
  private settle?: SettleLists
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
    this.forget(id)
    this.apply({ type: 'remove', id })
  }

  clear = (): void => {
    this.pending.length = 0
    for (const id of [...this.kept.keys()]) this.forget(id)
    this.apply({ type: 'clear' })
  }

  retryWithAi = (id: number): void => {
    if (!this.kept.has(id) || this.aiQueue.includes(id) || this.aiReading.has(id)) return
    this.aiQueue.push(id)
    this.apply({ type: 'ai-reading', id })
    this.pumpAi()
  }

  settled = async (): Promise<ParsedStatement[]> => {
    if (!isSettled(this.entries)) await new Promise<void>((resolve) => this.waiting.push(resolve))
    return readStatements(this.entries)
  }

  private apply(event: FilesEvent): void {
    this.entries = filesReducer(this.entries, event)
    // What is read changed: the lists are shown as the merge leaves them next to everything else.
    if (this.settle && (event.type === 'read' || event.type === 'remove')) this.entries = settleLists(this.entries, this.settle)
    this.publish(this.entries)
    if (isSettled(this.entries)) for (const resolve of this.waiting.splice(0)) resolve()
  }

  /** Drops a file kept for the AI, and stops its reading. */
  private forget(id: number): void {
    this.kept.delete(id)
    const queued = this.aiQueue.indexOf(id)
    if (queued !== -1) this.aiQueue.splice(queued, 1)
    this.aiReading.get(id)?.abort()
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
          (error: unknown) => {
            if (!(error instanceof StatementError)) {
              console.error(error)
              return this.apply({ type: 'failed', id, error: 'unreadable' })
            }
            this.apply(eventForRefusal(id, error.code, error.compat))
            // No parser reads it, and the AI can: it goes there without asking, as the page says before any file is added.
            if (error.compat) {
              this.kept.set(id, file)
              this.aiQueue.push(id)
              this.pumpAi()
            }
          },
        )
        .finally(() => {
          this.reading--
          this.pump()
        })
    }
  }

  private pumpAi(): void {
    while (this.aiReading.size < AI_CONCURRENCY && this.aiQueue.length > 0) {
      const id = this.aiQueue.shift()!
      const file = this.kept.get(id)!
      const abort = new AbortController()
      this.aiReading.set(id, abort)
      import('../app/pipeline')
        .then((pipeline) => {
          this.settle = pipeline.oneSourcePerDay
          return pipeline.readWithAi(file, { signal: abort.signal, onStage: (stage) => this.apply({ type: 'ai-reading', id, stage }) })
        })
        .then(
          (statements) => {
            this.kept.delete(id)
            this.apply({ type: 'read', id, statements })
          },
          (error: unknown) => {
            // Removed by the person: the entry is gone, and there is nothing to say.
            if (abort.signal.aborted) return
            if (!(error instanceof AiReadError)) console.error(error)
            this.apply({ type: 'ai-failed', id, error: error instanceof AiReadError ? error.code : 'unavailable' })
          },
        )
        .finally(() => {
          this.aiReading.delete(id)
          this.pumpAi()
        })
    }
  }
}

/** The upload page's file list. */
export function useStatementFiles(): StatementFiles {
  const [entries, setEntries] = useState<FileEntry[]>([])
  const [queue] = useState(() => new StatementQueue(setEntries))
  return { entries, add: queue.add, remove: queue.remove, clear: queue.clear, retryWithAi: queue.retryWithAi, settled: queue.settled }
}
