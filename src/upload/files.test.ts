import { describe, expect, it } from 'vitest'
import type { AiReadErrorCode, ParsedStatement, ProductKind } from '../domain/types'
import {
  DIRECTION_NOTE,
  MISSING_MOVEMENTS_NOTE,
  directionUnconfirmed,
  eventForRefusal,
  filesReducer,
  hasAiRead,
  isSettled,
  listCautions,
  mayMissMovements,
  partlyRead,
  partlyReadNote,
  readingProgress,
  readStatements,
  statementCautions,
  type FileEntry,
  type FilesEvent,
} from './files'

function statement(kind: ProductKind, statementDate: string, accountId = kind === 'credit-card' ? 'cc:0000' : 'bank:CR00'): ParsedStatement {
  return {
    fileName: `${statementDate}.pdf`,
    bank: 'bac',
    kind,
    statementDate,
    accounts: [{ id: accountId, kind, label: accountId }],
    transactions: [],
    controls: [],
  }
}

const run = (...events: FilesEvent[]) => events.reduce(filesReducer, [] as FileEntry[])
const add = (...names: string[]): FilesEvent => ({ type: 'add', files: names.map((name, id) => ({ id, name })) })

describe('filesReducer', () => {
  it('follows a file from queued to read', () => {
    const march = statement('credit-card', '2026-03-07')
    const queued = run(add('a.pdf'))
    expect(queued.map((entry) => entry.status)).toEqual(['queued'])
    expect(isSettled(queued)).toBe(false)

    const read = run(add('a.pdf'), { type: 'reading', id: 0 }, { type: 'read', id: 0, statements: [march] })
    expect(read[0]).toMatchObject({ status: 'read', statements: [march] })
    expect(isSettled(read)).toBe(true)
    expect(readStatements(read)).toEqual([march])
  })

  it('marks the same statement loaded under another file name as already added', () => {
    const entries = run(
      add('estado.pdf', 'estado (1).pdf'),
      { type: 'read', id: 0, statements: [statement('credit-card', '2026-03-07')] },
      { type: 'read', id: 1, statements: [statement('credit-card', '2026-03-07')] },
    )
    expect(entries.map((entry) => [entry.status, entry.error])).toEqual([
      ['read', undefined],
      ['error', 'duplicate'],
    ])
    expect(readStatements(entries)).toHaveLength(1)
  })

  it('does not confuse statements of the same date from different products or cards', () => {
    const entries = run(
      add('a.pdf', 'b.pdf', 'c.pdf'),
      { type: 'read', id: 0, statements: [statement('credit-card', '2026-03-31', 'cc:0000')] },
      { type: 'read', id: 1, statements: [statement('credit-card', '2026-03-31', 'cc:1111')] },
      { type: 'read', id: 2, statements: [statement('bank-account', '2026-03-31')] },
    )
    expect(entries.every((entry) => entry.status === 'read')).toBe(true)
  })

  it('lets one duplicate take over when the original is removed', () => {
    const entries = run(
      add('a.pdf', 'b.pdf', 'c.pdf'),
      { type: 'read', id: 0, statements: [statement('credit-card', '2026-03-07')] },
      { type: 'read', id: 1, statements: [statement('credit-card', '2026-03-07')] },
      { type: 'read', id: 2, statements: [statement('credit-card', '2026-03-07')] },
      { type: 'remove', id: 0 },
    )
    expect(entries.map((entry) => [entry.id, entry.status, entry.error])).toEqual([
      [1, 'read', undefined],
      [2, 'error', 'duplicate'],
    ])
  })

  it('ignores a result that arrives after its file was removed', () => {
    const before = run(add('a.pdf'), { type: 'remove', id: 0 })
    expect(filesReducer(before, { type: 'read', id: 0, statements: [statement('credit-card', '2026-03-07')] })).toBe(before)
    expect(filesReducer(before, { type: 'failed', id: 0, error: 'unreadable' })).toBe(before)
  })

  it('keeps every statement of a consolidated file, and drops them all with the file', () => {
    const card = statement('credit-card', '2026-03-07')
    const account = statement('bank-account', '2026-03-31')
    const entries = run(add('consolidado.pdf'), { type: 'read', id: 0, statements: [card, account] })
    expect(entries[0].status).toBe('read')
    expect(readStatements(entries)).toEqual([card, account])
    expect(readStatements(filesReducer(entries, { type: 'remove', id: 0 }))).toEqual([])
  })

  it('takes from a consolidated file only the statements not already loaded', () => {
    const card = statement('credit-card', '2026-03-07')
    const account = statement('bank-account', '2026-03-31')
    const entries = run(
      add('tarjeta.pdf', 'consolidado.pdf', 'otra-vez.pdf'),
      { type: 'read', id: 0, statements: [card] },
      { type: 'read', id: 1, statements: [card, account] },
      { type: 'read', id: 2, statements: [card, account] },
    )
    expect(entries.map((entry) => [entry.status, entry.error])).toEqual([
      ['read', undefined],
      ['read', undefined],
      ['error', 'duplicate'],
    ])
    expect(readStatements(entries)).toEqual([card, account])
  })

  it('does not accept a file that holds no statement', () => {
    expect(run(add('vacio.pdf'), { type: 'read', id: 0, statements: [] })[0]).toMatchObject({ status: 'error', error: 'unrecognized' })
  })
})

describe('mayMissMovements', () => {
  const control = (expected: number, actual: number) => ({ accountId: 'cc:0000', label: 'purchases', currency: 'CRC', expected, actual }) as const

  it('is true only when a printed total differs from what was read', () => {
    expect(mayMissMovements({ controls: [] })).toBe(false)
    expect(mayMissMovements({ controls: [control(1500, 1500)] })).toBe(false)
    expect(mayMissMovements({ controls: [control(1500, 1500), control(900, 750)] })).toBe(true)
  })
})

describe('readingProgress', () => {

  it('leaves failed files out of the reading progress', () => {
    const entries = run(
      add('a.pdf', 'b.pdf', 'c.pdf', 'd.pdf'),
      { type: 'read', id: 0, statements: [statement('credit-card', '2026-03-07')] },
      { type: 'failed', id: 1, error: 'password' },
      { type: 'reading', id: 2 },
    )
    expect(readingProgress(entries)).toEqual({ done: 1, total: 3 })
    expect(isSettled(entries)).toBe(false)
  })

  it('counts a file that is with the AI, and not one that waits for another try', () => {
    const reading = run(add('a.pdf'), eventForRefusal(0, 'unrecognized', 'text'))
    expect(readingProgress(reading)).toEqual({ done: 0, total: 1 })
    expect(isSettled(reading)).toBe(false)
    const failed = filesReducer(reading, { type: 'ai-failed', id: 0, error: 'unavailable' })
    expect(readingProgress(failed)).toEqual({ done: 0, total: 0 })
    expect(isSettled(failed)).toBe(true)
  })
})

describe('reading with AI', () => {
  /** `otro.pdf` was refused by the parsers and went to the AI; `bac.pdf` is still queued. */
  const sent = (way: 'text' | 'images' = 'text') => run(add('otro.pdf', 'bac.pdf'), eventForRefusal(0, way === 'text' ? 'unrecognized' : 'no-text', way))
  const after = (entries: FileEntry[], ...events: FilesEvent[]) => events.reduce(filesReducer, entries)

  it('sends a refused file to the AI only when it can be read that way', () => {
    expect(sent()[0]).toMatchObject({ status: 'ai-reading', compat: { reason: 'unknown-bank', way: 'text' } })
    expect(sent('images')[0]).toMatchObject({ status: 'ai-reading', compat: { reason: 'scan', way: 'images' } })
    expect(eventForRefusal(0, 'image', 'images')).toMatchObject({ type: 'ai-reading', compat: { reason: 'image', way: 'images' } })
    expect(eventForRefusal(0, 'password-protected', undefined)).toEqual({ type: 'failed', id: 0, error: 'password' })
    expect(eventForRefusal(0, 'not-pdf', undefined)).toEqual({ type: 'failed', id: 0, error: 'unrecognized' })
  })

  it('keeps why the file went to the AI while its stages come in', () => {
    const [entry] = after(sent(), { type: 'ai-reading', id: 0, stage: 'first-reading' })
    expect(entry).toMatchObject({ status: 'ai-reading', stage: 'first-reading', compat: { reason: 'unknown-bank', way: 'text' } })
  })

  it('locks personalisation only while a statement read with AI is loaded', () => {
    const reading = after(sent(), { type: 'ai-reading', id: 0, stage: 'first-reading' })
    expect(hasAiRead(reading)).toBe(false)
    const read = after(
      reading,
      { type: 'read', id: 0, statements: [statement('bank-account', '2026-03-31')] },
      { type: 'read', id: 1, statements: [statement('credit-card', '2026-03-07')] },
    )
    expect(hasAiRead(read)).toBe(true)
    expect(read[0].stage).toBeUndefined()
    // Removing it gives the person's choice back: nothing loaded was read with AI.
    expect(hasAiRead(after(read, { type: 'remove', id: 0 }))).toBe(false)
  })

  it('offers another try when the reading may pass, and clears the failure when it starts again', () => {
    for (const error of ['rate-limited', 'unavailable'] as const) {
      const [entry] = after(sent(), { type: 'ai-reading', id: 0, stage: 'preparing' }, { type: 'ai-failed', id: 0, error })
      expect(entry).toMatchObject({ status: 'ai-retry', retry: error, compat: { reason: 'unknown-bank', way: 'text' } })
      expect(entry.stage).toBeUndefined()
      expect(after([entry], { type: 'ai-reading', id: 0 })[0]).toMatchObject({ status: 'ai-reading', retry: undefined })
    }
  })

  it('ends the file when the reading cannot pass', () => {
    const failed = (error: AiReadErrorCode) => after(sent(), { type: 'ai-failed', id: 0, error })[0]
    expect(failed('not-a-statement')).toMatchObject({ status: 'error', error: 'not-a-statement' })
    expect(failed('too-many-pages')).toMatchObject({ status: 'error', error: 'too-many-pages' })
    expect(failed('unreadable-image')).toMatchObject({ status: 'error', error: 'bad-image' })
    expect(failed('password-protected')).toMatchObject({ status: 'error', error: 'password' })
  })

  it('calls a statement the AI read a duplicate when a parser already read it', () => {
    const march = statement('credit-card', '2026-03-07')
    const entries = after(sent(), { type: 'read', id: 1, statements: [march] }, { type: 'read', id: 0, statements: [march] })
    expect(entries[0]).toMatchObject({ status: 'error', error: 'duplicate' })
    expect(hasAiRead(entries)).toBe(false)
  })
})

describe('a list of transactions', () => {
  const months = ['2026-01-31', '2026-02-28', '2026-03-31'].map((date): ParsedStatement => ({ ...statement('bank-account', date), source: 'table', readWithAi: true }))
  const sent = () => run(add('movimientos.csv'), eventForRefusal(0, 'table', 'table'))

  it('goes to the AI as a list, and keeps personalisation on once it is read', () => {
    expect(sent()[0]).toMatchObject({ status: 'ai-reading', compat: { reason: 'list', way: 'table' } })
    const read = filesReducer(sent(), { type: 'read', id: 0, statements: months })
    expect(read[0].statements).toHaveLength(3)
    expect(hasAiRead(read)).toBe(true)
  })

  it('ends with its own words when the file is not a list, or cannot be opened', () => {
    const failed = (error: AiReadErrorCode) => filesReducer(sent(), { type: 'ai-failed', id: 0, error })[0]
    expect(failed('not-a-list')).toMatchObject({ status: 'error', error: 'not-a-list' })
    expect(failed('unreadable-file')).toMatchObject({ status: 'error', error: 'bad-file' })
    expect(failed('too-large')).toMatchObject({ status: 'error', error: 'too-large' })
  })

  it('is a duplicate when the same list is added again', () => {
    const twice = [eventForRefusal(1, 'table', 'table'), { type: 'read', id: 0, statements: months }, { type: 'read', id: 1, statements: months }].reduce<
      FileEntry[]
    >((entries, event) => filesReducer(entries, event as FilesEvent), run(add('movimientos.csv', 'movimientos (1).csv'), eventForRefusal(0, 'table', 'table')))
    expect(twice.map((entry) => entry.error)).toEqual([undefined, 'duplicate'])
  })
})

describe('partlyRead', () => {
  const part = (date: string, unread: number): ParsedStatement => ({ ...statement('credit-card', date), mergedFile: { parts: 5, unread } })
  const file = (statements: ParsedStatement[]) => run(add('todo-el-año.pdf'), { type: 'read', id: 0, statements })[0]

  it('counts the statements read of a PDF that holds several, only when some were not', () => {
    expect(partlyRead(file([part('2026-01-07', 2), part('2026-02-07', 2), part('2026-03-07', 2)]))).toEqual({ read: 3, parts: 5 })
    expect(partlyRead(file([part('2026-01-07', 0), part('2026-02-07', 0)]))).toBeNull()
    expect(partlyRead(file([statement('credit-card', '2026-01-07')]))).toBeNull()
  })

  it('says it in one sentence', () => {
    expect(partlyReadNote({ read: 3, parts: 5 })).toBe('Se leyeron 3 de sus 5 estados de cuenta.')
    expect(partlyReadNote({ read: 1, parts: 2 })).toBe('Se leyó 1 de sus 2 estados de cuenta.')
  })
})

describe('cautions of a list of transactions', () => {
  const failed = (label: 'balance' | 'direction') => ({ accountId: 'bank:CR00', label, currency: 'CRC', expected: 0, actual: 1 }) as const
  const month = (date: string, ...controls: ReturnType<typeof failed>[]): ParsedStatement => ({
    ...statement('bank-account', date),
    source: 'table',
    readWithAi: true,
    controls,
  })
  const read = (statements: ParsedStatement[]) => run(add('movimientos.csv'), { type: 'read', id: 0, statements })

  it('does not call an unconfirmed direction missing movements', () => {
    const january = month('2026-01-31', failed('direction'))
    expect(mayMissMovements(january)).toBe(false)
    expect(directionUnconfirmed(january)).toBe(true)
    expect(directionUnconfirmed(month('2026-01-31', failed('balance')))).toBe(false)
  })

  it('says each thing once for the file, whatever the months it covers', () => {
    const dates = ['2026-01-31', '2026-02-28', '2026-03-31']
    const [direction] = read(dates.map((date) => month(date, failed('direction'))))
    expect(listCautions(direction)).toEqual([DIRECTION_NOTE])
    const [both] = read(dates.map((date) => month(date, failed('direction'), failed('balance'))))
    expect(listCautions(both)).toEqual([DIRECTION_NOTE, MISSING_MOVEMENTS_NOTE])
    expect(listCautions(read(dates.map((date) => month(date)))[0])).toEqual([])
  })

  it('keeps one caution per statement for any other file, and none of those for a list', () => {
    const list = read(['2026-01-31', '2026-02-28'].map((date) => month(date, failed('balance'))))
    expect(statementCautions(list)).toEqual([])
    const pdf = run(add('estados.pdf'), {
      type: 'read',
      id: 0,
      statements: ['2026-01-31', '2026-02-28'].map((date) => ({ ...statement('bank-account', date), controls: [failed('balance')] })),
    })
    expect(statementCautions(pdf)).toHaveLength(2)
    expect(listCautions(pdf[0])).toEqual([])
  })
})
