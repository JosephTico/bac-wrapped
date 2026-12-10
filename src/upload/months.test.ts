import { describe, expect, it } from 'vitest'
import type { BankId, ParsedStatement, ProductKind } from '../domain/types'
import type { FileEntry } from './files'
import { alignsWithYear, buildCalendar, describeMonth, missingSentence, monthHead, productLine, statementLine } from './months'

/** An invented statement: one product, named by `id`, cut in `month`. */
function statement(kind: ProductKind, month: string, id: string, bank: BankId = 'bac'): ParsedStatement {
  return {
    fileName: `${id}-${month}.pdf`,
    bank,
    kind,
    statementDate: `${month}-${kind === 'credit-card' ? '07' : '28'}`,
    accounts: [{ id, kind, label: `${kind === 'credit-card' ? 'VISA' : 'CR00'} ···${id.slice(-4)}` }],
    transactions: [],
    controls: [],
  }
}

/** One file per group of statements, all read. */
const files = (...groups: ParsedStatement[][]): FileEntry[] =>
  groups.map((statements, id) => ({ id, name: `archivo-${id}.pdf`, order: id, status: 'read', statements }))

const months2026 = Array.from({ length: 12 }, (_, index) => `2026-${String(index + 1).padStart(2, '0')}`)
const states = (calendar: NonNullable<ReturnType<typeof buildCalendar>>) =>
  calendar.months.map((cell) => `${cell.card}/${cell.account}`)

describe('buildCalendar', () => {
  it('is null before any statement is read', () => {
    expect(buildCalendar([])).toBeNull()
    expect(buildCalendar([{ id: 0, name: 'a.pdf', order: 0, status: 'reading' }])).toBeNull()
  })

  it('fills every month of a full year of a card and an account', () => {
    const calendar = buildCalendar(
      files(...months2026.flatMap((month) => [[statement('credit-card', month, 'cc:1111')], [statement('bank-account', month, 'bank:CR01')]])),
    )!
    expect(calendar.year).toBe(2026)
    expect(states(calendar)).toEqual(Array(12).fill('full/full'))
    expect(calendar.outside).toEqual([])
    expect(missingSentence(calendar)).toBeNull()
  })

  it('marks a month between the first and the last statement as missing, and leaves the months around them empty', () => {
    const calendar = buildCalendar(files(...['2026-03', '2026-04', '2026-06'].map((month) => [statement('credit-card', month, 'cc:1111')])))!
    expect(states(calendar).slice(1, 7)).toEqual(['none/none', 'full/none', 'full/none', 'missing/none', 'full/none', 'none/none'])
    expect(calendar.months[4].missing.map((product) => product.label)).toEqual(['VISA ···1111'])
    expect(missingSentence(calendar)).toBe('Faltan estados de cuenta de mayo.')
  })

  it('does not call a month complete when one of two cards has no statement', () => {
    const calendar = buildCalendar(
      files(
        ...['2026-01', '2026-02', '2026-03'].map((month) => [statement('credit-card', month, 'cc:1111')]),
        ...['2026-01', '2026-03'].map((month) => [statement('credit-card', month, 'cc:2222')]),
      ),
    )!
    expect(states(calendar).slice(0, 3)).toEqual(['full/none', 'partial/none', 'full/none'])
    expect(calendar.months[1].missing.map(productLine)).toEqual(['BAC · Tarjeta de crédito · VISA ···2222'])
    expect(describeMonth(calendar.months[1], 2026)).toBe('febrero: tarjeta de crédito, falta 1 estado de cuenta')
  })

  it('counts a statement that names several cards as one statement to miss', () => {
    const family = (month: string): ParsedStatement => ({
      ...statement('credit-card', month, 'cc:1111'),
      accounts: ['cc:1111', 'cc:2222'].map((id) => ({ id, kind: 'credit-card', label: `VISA ···${id.slice(-4)}` })),
    })
    const calendar = buildCalendar(files([family('2026-01')], [family('2026-03')]))!
    expect(calendar.months[1].missing.map((product) => product.label)).toEqual(['VISA ···1111, VISA ···2222'])
    expect(describeMonth(calendar.months[1], 2026)).toBe('febrero: falta 1 estado de cuenta')
  })

  it('keeps the statements of a consolidated file together, under the file they came from', () => {
    const consolidated = [
      statement('credit-card', '2026-05', 'cc:davivienda:3333', 'davivienda'),
      statement('bank-account', '2026-05', 'bank:CR02', 'davivienda'),
      statement('bank-account', '2026-05', 'bank:CR03', 'davivienda'),
    ]
    const calendar = buildCalendar(files(consolidated))!
    const may = calendar.months[4]
    expect(`${may.card}/${may.account}`).toBe('full/full')
    expect(may.files).toEqual([{ entryId: 0, name: 'archivo-0.pdf', total: 3, months: 1, statements: consolidated }])
  })

  it('shows a month outside the year apart, and does not count it in the year', () => {
    const calendar = buildCalendar(
      files([statement('bank-account', '2025-12', 'bank:CR01')], ...['2026-01', '2026-02'].map((month) => [statement('bank-account', month, 'bank:CR01')])),
    )!
    expect(calendar.year).toBe(2026)
    expect(calendar.outside.map((cell) => [cell.month, cell.account, cell.counted])).toEqual([['2025-12', 'full', false]])
    expect(describeMonth(calendar.outside[0], 2026)).toBe('diciembre 2025: ahorros o tarjeta de débito')
    expect(states(calendar).slice(0, 3)).toEqual(['none/full', 'none/full', 'none/none'])
  })

  it('knows when a statement cut outside the year holds movements of the year', () => {
    // Cut in January 2026, with December's purchases: the story is about 2025, and it uses them.
    const cutInJanuary: ParsedStatement = {
      ...statement('credit-card', '2026-01', 'cc:1111'),
      transactions: [{ date: '2025-12-20' }, { date: '2025-12-28' }, { date: '2026-01-03' }] as ParsedStatement['transactions'],
    }
    const calendar = buildCalendar(files([cutInJanuary]))!
    expect(calendar.year).toBe(2025)
    expect(calendar.outside.map((cell) => [cell.month, cell.counted])).toEqual([['2026-01', true]])
  })

  it('tells two banks apart: a card with the same digits at another bank is another card', () => {
    const calendar = buildCalendar(
      files(
        ...['2026-01', '2026-02'].map((month) => [statement('credit-card', month, 'cc:1111')]),
        ...['2026-01', '2026-02'].map((month) => [statement('credit-card', month, 'cc:1111', 'bcr')]),
        [statement('bank-account', '2026-02', 'bank:CR09', 'bcr')],
      ).filter((entry) => !(entry.statements![0].bank === 'bcr' && entry.statements![0].statementDate.startsWith('2026-01'))),
    )!
    // BCR's card has one statement only (February), so January expects BAC's card alone.
    expect(states(calendar).slice(0, 2)).toEqual(['full/none', 'full/full'])
    expect(calendar.months[1].files.flatMap((file) => file.statements.map((read) => read.bank))).toEqual(['bac', 'bcr', 'bcr'])
  })

  it('reads a year with no transactions as the year of the latest statement', () => {
    expect(buildCalendar(files([statement('credit-card', '2025-11', 'cc:1111')], [statement('credit-card', '2026-01', 'cc:1111')]))!.year).toBe(2026)
  })
})

describe('describeMonth', () => {
  const calendar = buildCalendar(
    files(
      [statement('credit-card', '2026-01', 'cc:1111')],
      [statement('bank-account', '2026-01', 'bank:CR01')],
      [statement('credit-card', '2026-03', 'cc:1111')],
      [statement('bank-account', '2026-03', 'bank:CR01')],
    ),
  )!

  it('says what a month holds and what it lacks, without the year for a month of the year', () => {
    expect(describeMonth(calendar.months[0], 2026)).toBe('enero: tarjeta de crédito y ahorros o tarjeta de débito')
    expect(describeMonth(calendar.months[1], 2026)).toBe('febrero: faltan 2 estados de cuenta')
    expect(describeMonth(calendar.months[5], 2026)).toBe('junio: sin estados de cuenta')
  })
})

describe('monthHead', () => {
  it('splits a month of the year into its initial and the rest, with no year', () => {
    expect(monthHead('2026-03', 2026)).toEqual({ initial: 'm', rest: 'ar' })
    expect(monthHead('2026-09', 2026)).toEqual({ initial: 's', rest: 'ep' })
  })

  it('adds two digits of the year to a month outside the year', () => {
    expect(monthHead('2025-12', 2026)).toEqual({ initial: 'd', rest: 'ic', year: '25' })
    expect(monthHead('2027-01', 2026)).toEqual({ initial: 'e', rest: 'ne', year: '27' })
  })
})

describe('alignsWithYear', () => {
  it('puts months outside the year under their own month while no two are the same month', () => {
    expect(alignsWithYear([{ month: '2025-11' }, { month: '2025-12' }, { month: '2027-01' }])).toBe(true)
    expect(alignsWithYear([{ month: '2024-12' }, { month: '2025-12' }])).toBe(false)
  })
})

describe('statementLine and productLine', () => {
  it('name the bank, the kind and the masked product', () => {
    expect(statementLine(statement('credit-card', '2026-03', 'cc:1111'))).toBe('BAC · Tarjeta de crédito · VISA ···1111')
    expect(statementLine(statement('bank-account', '2026-03', 'bank:CR01', 'promerica'))).toBe('Promerica · Ahorros/Tarjeta de débito · CR00 ···CR01')
    expect(productLine({ key: 'bcr|cc:2222', bank: 'bcr', kind: 'credit-card', label: 'VISA ···2222' })).toBe('BCR · Tarjeta de crédito · VISA ···2222')
  })
})
