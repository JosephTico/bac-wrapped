import { describe, expect, it } from 'vitest'
import type { ParsedStatement, ProductKind } from '../domain/types'
import {
  filesReducer,
  isSettled,
  mayMissMovements,
  readingProgress,
  readStatements,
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
})
