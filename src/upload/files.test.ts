import { describe, expect, it } from 'vitest'
import type { ParsedStatement, ProductKind } from '../domain/types'
import {
  filesReducer,
  isSettled,
  missingMonths,
  readAsLabel,
  readingProgress,
  readStatements,
  summarize,
  summaryLines,
  type FileEntry,
  type FilesEvent,
} from './files'

function statement(kind: ProductKind, statementDate: string, accountId = kind === 'credit-card' ? 'cc:0000' : 'bank:CR00'): ParsedStatement {
  return {
    fileName: `${statementDate}.pdf`,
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

    const read = [{ type: 'reading', id: 0 } as const, { type: 'read', id: 0, statement: march } as const].reduce(filesReducer, queued)
    expect(read[0]).toMatchObject({ status: 'read', statement: march })
    expect(isSettled(read)).toBe(true)
    expect(readStatements(read)).toEqual([march])
  })

  it('marks the same statement loaded under another file name as already added', () => {
    const entries = run(
      add('estado.pdf', 'estado (1).pdf'),
      { type: 'read', id: 0, statement: statement('credit-card', '2026-03-07') },
      { type: 'read', id: 1, statement: statement('credit-card', '2026-03-07') },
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
      { type: 'read', id: 0, statement: statement('credit-card', '2026-03-31', 'cc:0000') },
      { type: 'read', id: 1, statement: statement('credit-card', '2026-03-31', 'cc:1111') },
      { type: 'read', id: 2, statement: statement('bank-account', '2026-03-31') },
    )
    expect(entries.every((entry) => entry.status === 'read')).toBe(true)
  })

  it('lets one duplicate take over when the original is removed', () => {
    const entries = run(
      add('a.pdf', 'b.pdf', 'c.pdf'),
      { type: 'read', id: 0, statement: statement('credit-card', '2026-03-07') },
      { type: 'read', id: 1, statement: statement('credit-card', '2026-03-07') },
      { type: 'read', id: 2, statement: statement('credit-card', '2026-03-07') },
      { type: 'remove', id: 0 },
    )
    expect(entries.map((entry) => [entry.id, entry.status, entry.error])).toEqual([
      [1, 'read', undefined],
      [2, 'error', 'duplicate'],
    ])
  })

  it('ignores a result that arrives after its file was removed', () => {
    const before = run(add('a.pdf'), { type: 'remove', id: 0 })
    expect(filesReducer(before, { type: 'read', id: 0, statement: statement('credit-card', '2026-03-07') })).toBe(before)
    expect(filesReducer(before, { type: 'failed', id: 0, error: 'unreadable' })).toBe(before)
  })

  it('leaves failed files out of the reading progress', () => {
    const entries = run(
      add('a.pdf', 'b.pdf', 'c.pdf', 'd.pdf'),
      { type: 'read', id: 0, statement: statement('credit-card', '2026-03-07') },
      { type: 'failed', id: 1, error: 'password' },
      { type: 'reading', id: 2 },
    )
    expect(readingProgress(entries)).toEqual({ done: 1, total: 3 })
    expect(isSettled(entries)).toBe(false)
  })
})

describe('missingMonths', () => {
  it('finds nothing in a run of consecutive months', () => {
    expect(missingMonths(['2026-01-07', '2026-02-07', '2026-03-07'].map((date) => statement('credit-card', date)))).toEqual([])
  })

  it('lists the gaps inside the range, in order, across a year change', () => {
    const dates = ['2026-02-07', '2025-11-07', '2026-04-07']
    expect(missingMonths(dates.map((date) => statement('credit-card', date)))).toEqual(['2025-12', '2026-01', '2026-03'])
  })

  it('checks cards and accounts apart', () => {
    const statements = [
      ...['2026-01-07', '2026-02-07', '2026-03-07'].map((date) => statement('credit-card', date)),
      statement('bank-account', '2026-01-31'),
      statement('bank-account', '2026-03-31'),
    ]
    expect(missingMonths(statements)).toEqual(['2026-02'])
  })

  it('does not ask for months before the first or after the last statement', () => {
    expect(missingMonths([statement('credit-card', '2026-06-07'), statement('bank-account', '2026-01-31')])).toEqual([])
  })
})

describe('summary', () => {
  const entriesFor = (statements: ParsedStatement[]) =>
    statements.reduce(
      (entries, read, id) => filesReducer(entries, { type: 'read', id, statement: read }),
      run(add(...statements.map((read) => read.fileName))),
    )

  it('counts statements and distinct months, leaving duplicates and failures out', () => {
    const entries = filesReducer(
      entriesFor([
        statement('credit-card', '2026-01-07'),
        statement('bank-account', '2026-01-31'),
        statement('credit-card', '2026-02-07'),
        statement('credit-card', '2026-02-07'),
      ]),
      { type: 'add', files: [{ id: 9, name: 'otro.pdf' }] },
    )
    const summary = summarize(filesReducer(entries, { type: 'failed', id: 9, error: 'unrecognized' }))
    expect(summary).toEqual({ statements: 3, months: 2, missing: [] })
    expect(summaryLines(summary)).toEqual({ count: '3 estados de cuenta · 2 meses', missing: null })
  })

  it('names the missing months', () => {
    const summary = summarize(entriesFor(['2026-01-07', '2026-03-07', '2026-06-07'].map((date) => statement('credit-card', date))))
    expect(summaryLines(summary)).toEqual({ count: '3 estados de cuenta · 3 meses', missing: 'Faltan febrero, abril y mayo.' })
  })

  it('agrees in number with a single statement and a single missing month', () => {
    expect(summaryLines({ statements: 1, months: 1, missing: [] }).count).toBe('1 estado de cuenta · 1 mes')
    expect(summaryLines({ statements: 2, months: 2, missing: ['2026-02'] }).missing).toBe('Falta febrero.')
  })

  it('adds the year when the same month is missing twice', () => {
    expect(summaryLines({ statements: 2, months: 2, missing: ['2025-03', '2026-03'] }).missing).toBe('Faltan marzo 2025 y marzo 2026.')
  })
})

describe('readAsLabel', () => {
  it('names the product and the month of the statement', () => {
    expect(readAsLabel(statement('credit-card', '2026-03-07'))).toBe('Tarjetas · marzo 2026')
    expect(readAsLabel(statement('bank-account', '2025-12-31'))).toBe('Cuentas · diciembre 2025')
  })
})
