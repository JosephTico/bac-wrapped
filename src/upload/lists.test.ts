import { describe, expect, it } from 'vitest'
import type { Account, ParsedStatement, ProductKind, Transaction } from '../domain/types'
import { oneSourcePerDay } from '../parser/sources'
import { COVERED_NOTE, coveredElsewhere, filesReducer, readStatements, settleLists, shownStatements, type FileEntry, type FilesEvent } from './files'
import { buildCalendar, statementLine } from './months'

/** Lists of transactions next to each other and next to PDFs: what the page keeps, and what it shows once the merge has settled them. */

const lastDay = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).toISOString().slice(0, 10)

interface Row {
  day: number
  amount: number
  currency?: 'CRC' | 'USD'
}

function rows(accountId: string, month: string, list: readonly Row[]): Transaction[] {
  return list.map(({ day, amount, currency = 'CRC' }, index) => ({
    id: `${month}-${index}`,
    accountId,
    date: `${month}-${String(day).padStart(2, '0')}`,
    description: `COMERCIO ${index}`,
    currency,
    amount,
    direction: 'out',
    kind: 'purchase',
  }))
}

/** One month of a list, as the list reader gives it. */
function listMonth(fileName: string, account: Account, month: string, list: readonly Row[]): ParsedStatement {
  return {
    fileName,
    bank: 'bac',
    kind: account.kind,
    statementDate: lastDay(month),
    accounts: [account],
    transactions: rows(account.id, month, list),
    controls: [],
    readWithAi: true,
    source: 'table',
  }
}

/** One PDF statement of a calendar month, read by a parser. */
function pdfMonth(account: Account, month: string, list: readonly Row[]): ParsedStatement {
  return {
    fileName: `${month}.pdf`,
    bank: 'bac',
    kind: account.kind,
    statementDate: lastDay(month),
    periodStart: `${month}-01`,
    accounts: [account],
    transactions: rows(account.id, month, list),
    controls: [],
  }
}

const account = (id: string, kind: ProductKind, label: string): Account => ({ id, kind, label })
/** A card whose list prints no digits: the reader names it by the file's layout. */
const NAMELESS_CARD = account('cc:bac:list-a1', 'credit-card', 'TARJETA')
const MONTHS = ['2026-01', '2026-02', '2026-03']

/** Every file is added, then read in order; the lists are settled after each one, as the page's queue does. */
function load(...files: { name: string; statements: ParsedStatement[] }[]): FileEntry[] {
  const add: FilesEvent = { type: 'add', files: files.map(({ name }, id) => ({ id, name })) }
  return files.reduce(
    (entries, { statements }, id) => settleLists(filesReducer(entries, { type: 'read', id, statements }), oneSourcePerDay),
    filesReducer([], add),
  )
}

const remove = (entries: FileEntry[], id: number) => settleLists(filesReducer(entries, { type: 'remove', id }), oneSourcePerDay)

describe('lists of transactions that share a month', () => {
  it('reads and shows the colones list and the dollars list of one card', () => {
    const card = account('cc:bac:7711', 'credit-card', 'TARJETA ···7711')
    const entries = load(
      { name: 'tarjeta-crc.csv', statements: MONTHS.map((month) => listMonth('tarjeta-crc.csv', card, month, [{ day: 5, amount: 12000 }])) },
      { name: 'tarjeta-usd.csv', statements: MONTHS.map((month) => listMonth('tarjeta-usd.csv', card, month, [{ day: 5, amount: 30, currency: 'USD' }])) },
    )
    expect(entries.map((entry) => entry.status)).toEqual(['read', 'read'])
    expect(readStatements(entries)).toHaveLength(6)
    const february = buildCalendar(entries)!.months[1]
    expect(february.files.map((file) => [file.name, file.months])).toEqual([
      ['tarjeta-crc.csv', 3],
      ['tarjeta-usd.csv', 3],
    ])
    expect(february.card).toBe('full')
    expect(february.missing).toEqual([])
  })

  it('reads seven lists without digits over the same months, and shows seven accounts', () => {
    const files = Array.from({ length: 7 }, (_, index) => {
      const name = `tarjeta-${index + 1}.xlsx`
      // Each file's purchases differ on a day they all share: that is how the merge tells seven cards apart.
      return { name, statements: MONTHS.map((month) => listMonth(name, NAMELESS_CARD, month, [{ day: 10, amount: 1000 + index }])) }
    })
    const entries = load(...files)
    expect(entries.map((entry) => entry.status)).toEqual(Array(7).fill('read'))
    const january = buildCalendar(entries)!.months[0]
    expect(january.files.map((file) => file.name)).toEqual(files.map((file) => file.name))
    expect(january.files.map((file) => statementLine(file.statements[0]).split(' · ').at(-1))).toEqual([
      'TARJETA',
      'TARJETA 2',
      'TARJETA 3',
      'TARJETA 4',
      'TARJETA 5',
      'TARJETA 6',
      'TARJETA 7',
    ])
    expect(january.missing).toEqual([])
  })

  it('keeps both of two exports of one account that overlap, and counts the shared month once', () => {
    const savings = account('bank:bac:4455', 'bank-account', 'CUENTA ···4455')
    const march = [{ day: 3, amount: 5000 }]
    const entries = load(
      { name: 'enero-marzo.csv', statements: ['2026-01', '2026-02', '2026-03'].map((month) => listMonth('enero-marzo.csv', savings, month, march)) },
      { name: 'marzo-abril.csv', statements: ['2026-03', '2026-04'].map((month) => listMonth('marzo-abril.csv', savings, month, march)) },
    )
    expect(entries.map((entry) => entry.status)).toEqual(['read', 'read'])
    const calendar = buildCalendar(entries)!
    expect(calendar.months[2].files.map((file) => file.name)).toEqual(['enero-marzo.csv'])
    expect(calendar.months[3].files.map((file) => [file.name, file.months])).toEqual([['marzo-abril.csv', 1]])
    // Removing the first export gives March back to the second: nothing was thrown away when it was read.
    expect(buildCalendar(remove(entries, 0))!.months[2].files.map((file) => file.name)).toEqual(['marzo-abril.csv'])
  })
})

describe('the same list twice', () => {
  const statements = (name: string) => MONTHS.map((month) => listMonth(name, NAMELESS_CARD, month, [{ day: 10, amount: 1000 }]))
  const twice = () => load({ name: 'tarjeta.csv', statements: statements('tarjeta.csv') }, { name: 'tarjeta (1).csv', statements: statements('tarjeta (1).csv') })

  it('calls the second one a copy, and only that one', () => {
    expect(twice().map((entry) => entry.error)).toEqual([undefined, 'duplicate'])
    expect(buildCalendar(twice())!.months[0].files.map((file) => file.name)).toEqual(['tarjeta.csv'])
  })

  it('lets the copy take over when the first is removed', () => {
    const left = remove(twice(), 0)
    expect(left).toHaveLength(1)
    expect(left[0]).toMatchObject({ name: 'tarjeta (1).csv', status: 'read', error: undefined })
    expect(buildCalendar(left)!.months[0].files.map((file) => [file.name, file.months])).toEqual([['tarjeta (1).csv', 3]])
  })
})

describe('a list beside the PDF statements of the same account', () => {
  const savings = account('bank:CR05000000000000004455', 'bank-account', 'CR05 ···4455')
  const listed = account('bank:bac:4455', 'bank-account', 'CUENTA ···4455')
  const spent = [{ day: 8, amount: 7000 }]
  const pdfs = ['2026-01', '2026-02'].map((month) => ({ name: `${month}.pdf`, statements: [pdfMonth(savings, month, spent)] }))
  const list = (months: string[]) => ({ name: 'movimientos.csv', statements: months.map((month) => listMonth('movimientos.csv', listed, month, spent)) })

  it('shows the months the PDFs cover once, under the PDFs, and the list only where it adds', () => {
    const entries = load(...pdfs, list(MONTHS))
    expect(entries.map((entry) => entry.status)).toEqual(['read', 'read', 'read'])
    const calendar = buildCalendar(entries)!
    expect(calendar.months[0].files.map((file) => file.name)).toEqual(['2026-01.pdf'])
    expect(calendar.months[1].files.map((file) => file.name)).toEqual(['2026-02.pdf'])
    expect(calendar.months[2].files.map((file) => [file.name, file.months])).toEqual([['movimientos.csv', 1]])
    // One account, under the name its statements print: no month is missed for a second one.
    expect(calendar.months.flatMap((cell) => cell.missing)).toEqual([])
    expect(statementLine(calendar.months[2].files[0].statements[0])).toContain('CR05 ···4455')
    expect(coveredElsewhere(entries[2])).toBe(false)
  })

  it('keeps a list that adds nothing as read, says so, and brings it back when the PDFs go', () => {
    const entries = load(...pdfs, list(['2026-01', '2026-02']))
    expect(entries[2]).toMatchObject({ status: 'read', error: undefined })
    expect(shownStatements(entries[2])).toEqual([])
    expect(coveredElsewhere(entries[2])).toBe(true)
    expect(COVERED_NOTE).toBe('Sus movimientos ya están en otros archivos.')
    expect(buildCalendar(entries)!.months[0].files.map((file) => file.name)).toEqual(['2026-01.pdf'])
    const alone = remove(remove(entries, 0), 1)
    expect(coveredElsewhere(alone[0])).toBe(false)
    expect(buildCalendar(alone)!.months[0].files.map((file) => [file.name, file.months])).toEqual([['movimientos.csv', 2]])
  })

  it('leaves the PDFs exactly as they were read', () => {
    const entries = load(...pdfs, list(MONTHS))
    expect(entries[0].settled).toBeUndefined()
    expect(shownStatements(entries[0])).toBe(entries[0].statements)
  })
})
