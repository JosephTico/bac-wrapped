import { describe, expect, test, vi } from 'vitest'
import { utils, write } from 'xlsx'
import type { ExtractedKind } from '../../ai/extract-contract'
import type { TableSample, TableStructure } from '../../ai/table'
import { TableError } from '../../ai/table'
import { AiReadError, type AiReadStage, type ParsedStatement } from '../../domain/types'
import { applyStructure } from './apply'
import { parseCents, parseDate } from './cells'
import { isTableFile } from './detect'
import { fallbackKind, ruleKind, rowParts } from './kinds'
import { maskCell, scrambleDigits, seededRandom } from './mask'
import { readList, readTable } from './read'
import { buildSample, descriptionShape, guessLayout } from './sample'
import { decodeText, parseDelimited } from './text'

// Invented data only: names, merchants and amounts below are made up.

const utf8 = (text: string) => new TextEncoder().encode(text)

function structureOf(overrides: Partial<TableStructure> = {}): TableStructure {
  return {
    header_rows: [0],
    first_data_row: 1,
    last_data_row: 1_000,
    date_column: 0,
    date_order: 'dmy',
    description_columns: [1],
    amounts: [{ kind: 'split', out_column: 2, in_column: 3, currency: null }],
    decimal_mark: '.',
    thousands_mark: ',',
    currency_column: null,
    currency_codes: [],
    file_currency: 'CRC',
    balance_column: null,
    reference_column: null,
    kind_column: null,
    kind_codes: [],
    card_column: null,
    product: 'bank-account',
    bank_name: 'Banco Ejemplo',
    account_last_digits: '4821',
    example_kinds: [],
    reading: 'first',
    ...overrides,
  }
}

const read = (rows: (string | number)[][], structure: TableStructure) => readList(rows, structure, { fileName: 'lista.csv', exampleKinds: new Map() })

describe('decodeText', () => {
  const text = 'Fecha;Descripción;Monto\n'
  test.each([
    ['UTF-8', utf8(text)],
    ['UTF-8 with a mark', new Uint8Array([0xef, 0xbb, 0xbf, ...utf8(text)])],
    ['Latin-1', new Uint8Array([...text].map((char) => char.charCodeAt(0)))],
    ['UTF-16 LE with a mark', new Uint8Array([0xff, 0xfe, ...[...text].flatMap((char) => [char.charCodeAt(0), 0])])],
    ['UTF-16 BE with a mark', new Uint8Array([0xfe, 0xff, ...[...text].flatMap((char) => [0, char.charCodeAt(0)])])],
    ['UTF-16 LE without a mark', new Uint8Array([...text].flatMap((char) => [char.charCodeAt(0), 0]))],
  ])('%s', (_, bytes) => {
    expect(decodeText(bytes)).toBe(text)
  })
})

describe('parseDelimited', () => {
  test.each([
    ['commas', 'a,b,c\n1,2,3\n4,5,6'],
    ['semicolons', 'a;b;c\n1;2;3\n4;5;6'],
    ['tabs', 'a\tb\tc\n1\t2\t3\n4\t5\t6'],
  ])('%s', (_, text) => {
    expect(parseDelimited(text)).toEqual([
      ['a', 'b', 'c'],
      ['1', '2', '3'],
      ['4', '5', '6'],
    ])
  })

  test('semicolons win over the decimal commas inside cells', () => {
    expect(parseDelimited('Fecha;Monto;Saldo\n01/02/2026;1.234,56;10,00\n02/02/2026;7,50;2,50')[1]).toEqual(['01/02/2026', '1.234,56', '10,00'])
  })

  test('quoted cells keep delimiters, doubled quotes and line breaks; blank lines keep their row', () => {
    const rows = parseDelimited('Fecha,Detalle,Monto\r\n\r\n01/02/2026,"PIZZA, ""LA"" ESQUINA\r\nSAN JOSE",1500.00\r\n02/02/2026,="0012",3\r\n\r\n')
    expect(rows).toEqual([['Fecha', 'Detalle', 'Monto'], [], ['01/02/2026', 'PIZZA, "LA" ESQUINA\r\nSAN JOSE', '1500.00'], ['02/02/2026', '0012', '3']])
  })

  test('an Excel sep= line names the delimiter', () => {
    expect(parseDelimited('sep=;\na;b,c\n1;2,3')).toEqual([
      ['a', 'b,c'],
      ['1', '2,3'],
    ])
  })
})

describe('parseDate', () => {
  test.each([
    ['15/01/2026', 'dmy', '2026-01-15'],
    ['01/15/2026', 'mdy', '2026-01-15'],
    ['2026-01-15', 'dmy', '2026-01-15'],
    ['2026/1/5', 'ymd', '2026-01-05'],
    ['5.1.26', 'dmy', '2026-01-05'],
    ['15-ENE-2026', 'mdy', '2026-01-15'],
    ['15 de enero de 2026', 'dmy', '2026-01-15'],
    ['Jan 15, 2026', 'dmy', '2026-01-15'],
    ['15/09/2026 14:03:22', 'dmy', '2026-09-15'],
    ['2026-01-15T00:00:00', 'mdy', '2026-01-15'],
    ['15-SET-26', 'dmy', '2026-09-15'],
    ['20260115', 'ymd', '2026-01-15'],
    [46037, 'dmy', '2026-01-15'],
  ] as const)('%s read %s', (cell, order, iso) => {
    expect(parseDate(cell, order)).toBe(iso)
  })

  test.each([
    ['15/01/2026', 'mdy'],
    ['31/02/2026', 'dmy'],
    ['00/00/0000', 'dmy'],
    ['TOTAL', 'dmy'],
    ['', 'dmy'],
  ] as const)('%s is not a date in %s', (cell, order) => {
    expect(parseDate(cell, order)).toBeUndefined()
  })
})

describe('parseCents', () => {
  test.each([
    ['1,234.56', '.', 123456],
    ['1.234,56', ',', 123456],
    ['1 234,56', ',', 123456],
    ['-1,234.56', '.', -123456],
    ['1,234.56-', '.', -123456],
    ['(1,234.56)', '.', -123456],
    ['₡15.000,00', ',', 1500000],
    ['$ 12.50', '.', 1250],
    ['USD -3.5', '.', -350],
    ['1500', '.', 150000],
    ['0,30', ',', 30],
    [-1234.5, ',', -123450],
  ] as const)('%s with %s', (cell, decimal, cents) => {
    expect(parseCents(cell, decimal)).toBe(cents)
  })

  test.each([
    ['1.234,56', '.'],
    ['1,234.56', ','],
    ['12,34,5', '.'],
    ['ABC', '.'],
  ] as const)('%s does not read with %s', (cell, decimal) => {
    expect(parseCents(cell, decimal)).toBeUndefined()
  })
})

describe('isTableFile', () => {
  const head = (bytes: number[] | string) => (typeof bytes === 'string' ? utf8(bytes) : new Uint8Array(bytes)).buffer as ArrayBuffer
  test.each([
    ['movimientos.csv', 'Fecha,Monto\n', true],
    ['movimientos.txt', 'Fecha\tMonto\n', true],
    ['movimientos.xls', '<html><table>', true],
    ['movimientos.xls', [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], true],
    ['movimientos.xlsx', [0x50, 0x4b, 0x03, 0x04], true],
    ['movimientos.csv', [0xff, 0xfe, 0x46, 0], true],
    ['estado.pdf', '%PDF-1.7', false],
    ['estado.csv', '%PDF-1.7', false],
    ['foto.csv', [0xff, 0xd8, 0xff, 0xe0], false],
    ['documento.docx', [0x50, 0x4b, 0x03, 0x04], false],
    ['notas.csv', [0x50, 0x4b, 0x03, 0x04], false],
  ])('%s', (name, bytes, expected) => {
    expect(isTableFile(new File([], name), head(bytes))).toBe(expected)
  })
})

describe('masking', () => {
  test('no digit of an amount survives in its place, and its format does', () => {
    const random = seededRandom(7)
    for (const amount of ['1,234.56', '-15.000,00', '(980.10)', '0.45', '₡1 250 000,00', '12500']) {
      const masked = scrambleDigits(amount, random)
      expect(masked.replace(/\d/g, '9')).toBe(amount.replace(/\d/g, '9'))
      ;[...amount].forEach((char, index) => {
        if (/\d/.test(char)) expect(masked[index]).not.toBe(char)
      })
      expect(masked).not.toMatch(/^\D*0\d/)
    }
  })

  test('the same seed masks the same way', () => {
    expect(scrambleDigits('9,876.54', seededRandom(3))).toBe(scrambleDigits('9,876.54', seededRandom(3)))
  })

  test('identifiers keep their last four digits; e-mail addresses and phones are hidden; dates and names stay', () => {
    const random = seededRandom(1)
    expect(maskCell('Cuenta 100200300456789', false, random)).toBe('Cuenta ···6789')
    expect(maskCell('4111-22XX-XXXX-1234', false, random)).toBe('···1234')
    expect(maskCell('ana.mora@correo.example', false, random)).toBe('[email]')
    expect(maskCell('SINPE MOVIL 8888-1234 ANA MORA', false, random)).toBe('SINPE MOVIL [phone] ANA MORA')
    expect(maskCell('15/01/2026', true, random)).toBe('15/01/2026')
    expect(maskCell('1234', false, random)).toBe('1234')
    expect(maskCell(-1234.5, false, random)).not.toContain('1234')
    expect(maskCell('ABONO 1,250.00 CUOTA', false, random)).toMatch(/^ABONO \d,\d{3}\.\d{2} CUOTA$/)
  })

  test('the sample holds the head, the tail and one example per description shape, every amount masked', () => {
    const rows: string[][] = [['Banco Ejemplo'], ['Cuenta 100200300456789'], ['Fecha', 'Descripción', 'Monto']]
    for (let day = 1; day <= 28; day++) rows.push([`${day}/03/2026`, day % 2 ? `SINPE MOVIL ${day} almuerzo` : `PIZZERIA ${String.fromCharCode(64 + day).repeat(2)}`, `${day}12.34`])
    rows.push(['', 'Total', '99,999.99'])
    const layout = guessLayout(rows)
    expect(layout.descriptionColumn).toBe(1)
    expect(layout.headerRow).toBe(2)
    const { sample, exampleRows } = buildSample(rows, layout, 42)
    expect(sample.head).toHaveLength(20)
    expect(sample.tail).toHaveLength(8)
    expect(sample.rows).toBe(rows.length)
    expect(sample.tail[7][2]).toMatch(/^\d{2},\d{3}\.\d{2}$/)
    expect(sample.head[1][0]).toBe('Cuenta ···6789')
    expect(descriptionShape('SINPE MOVIL 8888 Pizza')).toBe('SINPE MOVIL')
    // One SINPE MOVIL example, the most frequent shape first, then one per pizzeria.
    expect(sample.examples[0][1]).toMatch(/^SINPE MOVIL/)
    expect(sample.examples).toHaveLength(15)
    expect(exampleRows[0]).toBe(3)
    const amounts = rows.slice(3, 31).map((row) => row[2])
    for (const row of [...sample.head, ...sample.tail, ...sample.examples]) for (const cell of row) expect(amounts).not.toContain(cell)
  })
})

describe('applyStructure', () => {
  test('debit and credit columns, a title block and footer totals that match', () => {
    const rows = [
      ['Banco Ejemplo', '', '', ''],
      ['Fecha', 'Concepto', 'Débito', 'Crédito'],
      ['30/12/2025', 'PIZZERIA LA ESQUINA', '1,500.00', ''],
      ['02/01/2026', 'SALARIO EMPRESA X', '', '250,000.00'],
      ['05/01/2026', 'COMISION POR SALDO MINIMO', '2,000.00', ''],
      ['', 'Total', '3,500.00', '250,000.00'],
    ]
    const result = read(rows, structureOf({ header_rows: [1], first_data_row: 2, last_data_row: 4 }))
    expect(result.applied.unparsed).toEqual([])
    expect(result.statements.map((statement) => [statement.periodStart, statement.statementDate, statement.transactions.length])).toEqual([
      ['2025-12-01', '2025-12-31', 1],
      ['2026-01-01', '2026-01-05', 2],
    ])
    expect(result.statements[1].transactions.map((row) => [row.kind, row.direction, row.amount])).toEqual([
      ['payroll', 'in', 250000],
      ['fee', 'out', 2000],
    ])
    expect(result.statements[1].controls.map((control) => [control.label, control.expected, control.actual])).toEqual([
      ['rows', 0, 0],
      ['debits', 3500, 3500],
      ['credits', 250000, 250000],
    ])
    expect(result.failures).toBe(0)
    expect(result.statements[0]).toMatchObject({ bank: 'other', bankName: 'Banco Ejemplo', readWithAi: true, source: 'table', kind: 'bank-account' })
    expect(result.statements[0].accounts[0]).toMatchObject({ id: 'bank:other:banco-ejemplo:4821', accountNumber: '4821', currency: 'CRC' })
  })

  test('a removed row fails the footer totals', () => {
    const rows = [
      ['Fecha', 'Concepto', 'Débito', 'Crédito'],
      ['01/02/2026', 'PIZZERIA LA ESQUINA', '1,500.00', ''],
      ['03/02/2026', 'PANADERIA', '500.00', ''],
      ['', 'Total', '2,000.00', '0.00'],
    ]
    const result = read([rows[0], rows[1], rows[3]], structureOf({ last_data_row: 1 }))
    expect(result.failures).toBe(1)
    expect(result.statements[0].controls.find((control) => control.label === 'debits')).toMatchObject({ expected: 2000, actual: 1500 })
  })

  test.each([
    ['negative means out', 'in', '-1.500,00', '250.000,00'],
    ['positive means out (a card)', 'out', '1.500,00', '-250.000,00'],
  ] as const)('one signed column: %s', (_, positive, first, second) => {
    const rows = [
      ['Date', 'Description', 'Amount'],
      ['01/31/2026', 'SUPERMERCADO', first],
      ['02/01/2026', 'PAYMENT THANK YOU', second],
    ]
    const result = applyStructure(rows, structureOf({ date_order: 'mdy', decimal_mark: ',', thousands_mark: '.', amounts: [{ kind: 'signed', column: 2, positive, currency: null }] }))
    expect(result.movements.map((row) => [row.date, row.cents, row.direction])).toEqual([
      ['2026-01-31', 150000, 'out'],
      ['2026-02-01', 25000000, 'in'],
    ])
  })

  test('an amount with a D/C column, a currency column with its own codes, and no header', () => {
    const rows = [
      ['2026-03-01', 'DEPOSITO', '100.00', 'C', 'DOL'],
      ['2026-03-02', 'RETIRO CAJERO', '40.00', 'D', 'COL'],
      ['2026-03-03', 'CUOTA', '5.00', 'X', 'COL'],
    ]
    const result = applyStructure(
      rows,
      structureOf({
        header_rows: [],
        first_data_row: 0,
        date_order: 'ymd',
        amounts: [{ kind: 'unsigned', column: 2, direction_column: 3, out_codes: ['D'], in_codes: ['C'], currency: null }],
        currency_column: 4,
        currency_codes: [{ code: 'DOL', currency: 'USD' }],
        file_currency: null,
      }),
    )
    expect(result.movements.map((row) => [row.direction, row.currency])).toEqual([
      ['in', 'USD'],
      ['out', 'CRC'],
    ])
    expect(result.unparsed).toEqual([2])
  })

  test('one amount column per currency', () => {
    const rows = [
      ['Fecha', 'Detalle', 'Colones', 'Dólares'],
      ['10/04/2026', 'TIENDA', '5000.00', ''],
      ['11/04/2026', 'ONLINE STORE', '', '12.99'],
    ]
    const result = applyStructure(
      rows,
      structureOf({
        amounts: [
          { kind: 'signed', column: 2, positive: 'out', currency: 'CRC' },
          { kind: 'signed', column: 3, positive: 'out', currency: 'USD' },
        ],
        file_currency: null,
      }),
    )
    expect(result.movements.map((row) => [row.currency, row.cents])).toEqual([
      ['CRC', 500000],
      ['USD', 1299],
    ])
  })

  test('the other date order is used when only it reads every row, and that is said', () => {
    const rows = [
      ['Fecha', 'Detalle', 'Débito', 'Crédito'],
      ['01/05/2026', 'A', '1.00', ''],
      ['01/13/2026', 'B', '1.00', ''],
    ]
    const result = applyStructure(rows, structureOf())
    expect(result.dateOrder).toBe('mdy')
    expect(result.dateOrderSwapped).toBe(true)
    expect(result.movements.map((row) => row.date)).toEqual(['2026-01-05', '2026-01-13'])
  })

  test('when both orders read every row, the one that keeps the rows in date order wins', () => {
    const rows = [
      ['Fecha', 'Detalle', 'Débito', 'Crédito'],
      ['05/01/2026', 'A', '1.00', ''],
      ['01/02/2026', 'B', '1.00', ''],
      ['10/02/2026', 'C', '1.00', ''],
    ]
    expect(applyStructure(rows, structureOf({ date_order: 'mdy' })).dateOrder).toBe('dmy')
    expect(applyStructure(rows, structureOf({ date_order: 'dmy' })).dateOrderSwapped).toBe(false)
  })

  test('rows that do not read are counted, a wrapped description joins its row, a Saldo anterior line opens the balance', () => {
    const rows = [
      ['Fecha', 'Detalle', 'Débito', 'Crédito', 'Saldo'],
      ['', 'SALDO ANTERIOR', '', '', '10,000.00'],
      ['01/06/2026', 'TRANSFERENCIA A', '1,000.00', '', '9,000.00'],
      ['', 'ANA MORA', '', '', ''],
      ['xx/06/2026', 'B', '1,000.00', '', '8,000.00'],
      ['03/06/2026', 'C', 'abc', '', '8,000.00'],
    ]
    const result = applyStructure(rows, structureOf({ balance_column: 4 }))
    expect(result.movements.map((row) => row.description)).toEqual(['TRANSFERENCIA A ANA MORA'])
    expect(result.unparsed).toEqual([4, 5])
    expect(result.printed).toContainEqual({ label: 'opening', currency: 'CRC', cents: 1_000_000 })
  })

  const dated = (day: number) => `2026-03-${String(day).padStart(2, '0')}`
  const signedAt = (positive: 'in' | 'out', product: 'bank-account' | 'credit-card' = 'bank-account', balance: number | null = null) =>
    structureOf({ header_rows: [], first_data_row: 0, date_order: 'ymd', amounts: [{ kind: 'signed', column: 2, positive, currency: null }], balance_column: balance, product })

  test('a sign the wording contradicts is turned; debit and credit columns and D/C codes never are', () => {
    const rows = [
      ['2026-03-01', 'COMISION POR SALDO MINIMO', '1500.00'],
      ['2026-03-02', 'SALARIO EMPRESA X', '-250000.00'],
      ['2026-03-03', 'PAGO TARJETA CREDITO', '20000.00'],
      ['2026-03-04', 'TIENDA', '700.00'],
    ]
    const signed = applyStructure(rows, signedAt('in'))
    expect(signed).toMatchObject({ directionsTurned: true, signEvidence: 'wording' })
    expect(signed.movements.map((row) => row.direction)).toEqual(['out', 'in', 'out', 'out'])
    const split = applyStructure(
      rows.map(([date, text, amount]) => [date, text, amount.startsWith('-') ? '' : amount, amount.startsWith('-') ? amount.slice(1) : '']),
      structureOf({ header_rows: [], first_data_row: 0, date_order: 'ymd', amounts: [{ kind: 'split', out_column: 3, in_column: 2, currency: null }] }),
    )
    expect(split).toMatchObject({ directionsTurned: false, signEvidence: 'columns' })
    const coded = applyStructure(
      rows.map(([date, text, amount]) => [date, text, amount.replace('-', ''), amount.startsWith('-') ? 'D' : 'C']),
      structureOf({ header_rows: [], first_data_row: 0, date_order: 'ymd', amounts: [{ kind: 'unsigned', column: 2, direction_column: 3, out_codes: ['D'], in_codes: ['C'], currency: null }] }),
    )
    expect(coded).toMatchObject({ directionsTurned: false, signEvidence: 'columns' })
  })

  test('the balance column outranks the wording', () => {
    // Read as `positive: in`, the three charges are money out, as their wording says; only the other sign makes the balance follow.
    const rows = [
      [dated(1), 'COMISION A', '-1000.00', '11000.00'],
      [dated(2), 'COMISION B', '-500.00', '11500.00'],
      [dated(3), 'COMISION C', '-200.00', '11700.00'],
      [dated(4), 'TIENDA', '300.00', '11400.00'],
    ]
    const result = applyStructure(rows, signedAt('in', 'bank-account', 3))
    expect(result).toMatchObject({ directionsTurned: true, signEvidence: 'balance' })
    expect(result.movements.map((row) => row.direction)).toEqual(['in', 'in', 'in', 'out'])
    const newestFirst = applyStructure([...rows].reverse(), signedAt('out', 'bank-account', 3))
    expect(newestFirst).toMatchObject({ directionsTurned: false, signEvidence: 'balance' })
  })

  test('a card list of eight rows or more with more than three credits per debit is turned; an account never is', () => {
    const rows = Array.from({ length: 9 }, (_, index) => [dated(index + 1), `TIENDA ${'ABCDEFGHI'[index]}X`, '25.00'])
    rows.push([dated(10), 'SU PAGO GRACIAS', '-200.00'])
    const card = applyStructure(rows, signedAt('in', 'credit-card'))
    expect(card).toMatchObject({ directionsTurned: true, signEvidence: 'counts' })
    expect(card.movements.filter((row) => row.direction === 'out')).toHaveLength(9)
    const account = applyStructure(rows, signedAt('in'))
    expect(account).toMatchObject({ directionsTurned: false, signEvidence: 'none' })
  })

  test('a signed list nothing confirms carries a failed direction control on every month, which asks for no second reading', () => {
    const rows = [
      ['2026-02-27', 'TIENDA', '-25000.00'],
      [dated(1), 'FARMACIA', '-10000.00'],
    ]
    const result = read(rows, signedAt('in'))
    expect(result.statements.map((statement) => statement.controls.filter((control) => control.label === 'direction'))).toEqual([
      [{ accountId: 'bank:other:banco-ejemplo:4821', label: 'direction', currency: 'CRC', expected: 0, actual: 1 }],
      [{ accountId: 'bank:other:banco-ejemplo:4821', label: 'direction', currency: 'CRC', expected: 0, actual: 1 }],
    ])
    expect(result.failures).toBe(0)
  })

  test('a card list that prints no currency is in the currency its amounts show, whatever the answer says', async () => {
    const list = (amounts: string[]) => ['Fecha;Detalle;Monto', ...amounts.map((amount, index) => `0${index + 1}/03/2026;TIENDA ${'ABCDE'[index]}X;${amount}`)].join('\n')
    const answer = structureOf({ last_data_row: 5, amounts: [{ kind: 'signed', column: 2, positive: 'out', currency: null }], decimal_mark: ',', thousands_mark: '.', file_currency: 'CRC', product: 'credit-card' })
    const ask = vi.fn(async () => answer)
    const dollars = await readTable(new File([list(['12,99', '45,50', '8,75', '120,00', '-300,00'])], 'tarjeta-1.csv'), { structure: ask })
    const colones = await readTable(new File([list(['15.000,00', '4.500,00', '23.750,00', '9.900,00', '-100.000,00'])], 'tarjeta-2.csv'), { structure: ask })
    expect(dollars.flatMap((statement) => statement.transactions.map((row) => row.currency))).toEqual(['USD', 'USD', 'USD', 'USD', 'USD'])
    expect(colones.flatMap((statement) => statement.transactions.map((row) => row.currency))).toEqual(['CRC', 'CRC', 'CRC', 'CRC', 'CRC'])
    expect(applyStructure([['01/03/2026', 'X', '1500.00']], { ...answer, header_rows: [], first_data_row: 0, decimal_mark: '.' }).currencyFromAmounts).toBe('CRC')
  })

  test('a list that names its currency, in its title, its amounts or a column, is never read from its amounts', () => {
    const small = [['Movimientos en colones'], ['Fecha', 'Detalle', 'Monto'], ['01/03/2026', 'TIENDA', '-12.99'], ['02/03/2026', 'TIENDA', '-3.50']]
    const signed = structureOf({ header_rows: [1], first_data_row: 2, amounts: [{ kind: 'signed', column: 2, positive: 'in', currency: null }], file_currency: 'CRC' })
    const titled = applyStructure(small, signed)
    expect(titled.currencyFromAmounts).toBeUndefined()
    expect(titled.movements.map((row) => row.currency)).toEqual(['CRC', 'CRC'])
    const marked = applyStructure([small[1], ['01/03/2026', 'TIENDA', '₡-12.99']], { ...signed, header_rows: [0], first_data_row: 1 })
    expect(marked.movements[0].currency).toBe('CRC')
    expect(applyStructure([small[1], small[2]], { ...signed, header_rows: [0], first_data_row: 1 }).currencyFromAmounts).toBe('USD')
  })

  test('the currency a row prints beats the currency the structure gives its amount column', () => {
    const rows = [
      ['Fecha', 'Detalle', 'Monto', 'Moneda'],
      ['01/03/2026', 'TIENDA', '-10.00', 'USD'],
    ]
    const result = applyStructure(rows, structureOf({ amounts: [{ kind: 'signed', column: 2, positive: 'in', currency: 'CRC' }], currency_column: 3 }))
    expect(result.movements[0].currency).toBe('USD')
  })

  test('a D/C column named as the kind column too gives no kind code', () => {
    const rows = [['2026-03-01', 'TIENDA', '10.00', 'D']]
    const result = applyStructure(
      rows,
      structureOf({
        header_rows: [],
        first_data_row: 0,
        date_order: 'ymd',
        amounts: [{ kind: 'unsigned', column: 2, direction_column: 3, out_codes: ['D'], in_codes: ['C'], currency: null }],
        kind_column: 3,
        kind_codes: [{ code: 'D', kind: 'other' }],
      }),
    )
    expect(result.movements[0].code).toBeUndefined()
  })
})

describe('statements', () => {
  const ledger = [
    ['Fecha', 'Detalle', 'Débito', 'Crédito', 'Saldo'],
    ['28/12/2025', 'SALARIO', '', '500,000.00', '500,000.00'],
    ['30/12/2025', 'SUPER', '20,000.00', '', '480,000.00'],
    ['02/01/2026', 'SINPE MOVIL pizza', '5,000.00', '', '475,000.00'],
    ['15/01/2026', 'INTERESES GANADOS', '', '100.00', '475,100.00'],
    ['01/02/2026', 'PAGO TARJETA CREDITO', '100,000.00', '', '375,100.00'],
  ]

  test('one statement per month across a year end, each with a balance control that passes', () => {
    const result = read(ledger, structureOf({ balance_column: 4 }))
    expect(result.statements.map((statement) => statement.periodStart)).toEqual(['2025-12-01', '2026-01-01', '2026-02-01'])
    expect(result.statements.map((statement) => statement.statementDate)).toEqual(['2025-12-31', '2026-01-31', '2026-02-01'])
    expect(result.statements.flatMap((statement) => statement.controls.filter((control) => control.label === 'balance').map((control) => control.expected === control.actual))).toEqual([true, true, true])
    expect(result.failures).toBe(0)
  })

  test('a list printed newest first comes out in date order', () => {
    const result = read([ledger[0], ...ledger.slice(1).reverse()], structureOf({ balance_column: 4 }))
    expect(result.statements[0].transactions.map((row) => row.description)).toEqual(['SALARIO', 'SUPER'])
    expect(result.failures).toBe(0)
  })

  test('removing a row fails the balance of its month', () => {
    const result = read([...ledger.slice(0, 3), ...ledger.slice(4)], structureOf({ balance_column: 4 }))
    const january = result.statements[1].controls.find((control) => control.label === 'balance')
    expect(january).toMatchObject({ expected: 475_100, actual: 480_100 })
    expect(result.failures).toBeGreaterThan(0)
  })

  test('no printed digits: the account is named by the layout, the same for two files of it', () => {
    const structure = structureOf({ account_last_digits: null, bank_name: 'BAC Credomatic' })
    const a = read(ledger, structure).statements[0].accounts[0].id
    const b = read(ledger.slice(0, 3), structure).statements[0].accounts[0].id
    expect(a).toMatch(/^bank:bac:list-[0-9a-f]{8}$/)
    expect(b).toBe(a)
  })

  test('a kind column maps through its codes, and the AI example kinds complete what the rules do not know', () => {
    const rows = [
      ['Fecha', 'Detalle', 'Monto', 'Tipo'],
      ['01/03/2026', 'AUTOMERCADO', '10.00', 'CP'],
      ['02/03/2026', 'CLUB DEPORTIVO', '20.00', ''],
      ['03/03/2026', 'CLUB DEPORTIVO SUR', '30.00', ''],
      ['04/03/2026', 'VARIOS', '40.00', ''],
    ]
    const structure = structureOf({
      amounts: [{ kind: 'signed', column: 2, positive: 'out', currency: null }],
      kind_column: 3,
      kind_codes: [{ code: 'CP', kind: 'purchase' }],
    })
    const kinds = (exampleKinds: Map<string, 'transfer'>) => readList(rows, structure, { fileName: 'l.csv', exampleKinds }).statements[0].transactions.map((row) => row.kind)
    expect(kinds(new Map())).toEqual(['purchase', 'other', 'other', 'other'])
    expect(kinds(new Map([['CLUB DEPORTIVO', 'transfer']]))).toEqual(['purchase', 'transfer', 'transfer', 'other'])
  })

  test('on a credit card an example kind only an account can have is not believed', () => {
    const rows = [
      ['Fecha', 'Detalle', 'Monto'],
      ['01/03/2026', 'SODA LA ESQUINA', '10.00'],
      ['02/03/2026', 'SODA LA ESQUINA', '20.00'],
      ['03/03/2026', 'CARGO VARIOS', '30.00'],
    ]
    const structure = structureOf({ product: 'credit-card', amounts: [{ kind: 'signed', column: 2, positive: 'out', currency: null }] })
    const exampleKinds = new Map<string, ExtractedKind>([
      ['SODA LA', 'sinpe-movil'],
      ['CARGO VARIOS', 'fee'],
    ])
    const kinds = readList(rows, structure, { fileName: 'l.csv', exampleKinds }).statements[0].transactions.map((row) => row.kind)
    expect(kinds).toEqual(['purchase', 'purchase', 'fee'])
  })
})

describe('kinds', () => {
  test.each([
    ['SINPE MOVIL Almuerzo', 'out', 'bank-account', 'sinpe-movil'],
    ['TEF DE: ANA MORA SOLIS', 'in', 'bank-account', 'transfer'],
    ['DTR SINPE ANA MORA', 'in', 'bank-account', 'transfer'],
    ['PAGO 4111********1234', 'out', 'bank-account', 'card-payment'],
    ['COMPRAS EN COMERCIOS - 123 +002AUTOMERCADO', 'out', 'bank-account', 'purchase'],
    ['RET. S/TARJETA 1234', 'out', 'bank-account', 'cash-withdrawal'],
    ['COMISION RETIRO CAJERO OTRAS REDES', 'out', 'bank-account', 'fee'],
    ['QUINCENA EMPRESA', 'in', 'bank-account', 'payroll'],
    ['INTERESES GANADOS', 'in', 'bank-account', 'interest'],
    ['SU PAGO GRACIAS', 'in', 'credit-card', 'card-payment'],
    ['PAGO RED PUNTOS', 'in', 'credit-card', 'points-redemption'],
    ['CASH BACK', 'in', 'credit-card', 'points-redemption'],
    ['IVA - INTERESES', 'out', 'credit-card', 'tax'],
    ['MONTO POR INTERESES CORRIENTES', 'out', 'credit-card', 'interest'],
    ['GESTION DE COBRO', 'out', 'credit-card', 'fee'],
    ['SEGURO DE PROTECCION', 'out', 'credit-card', 'other'],
    ['ANA MORA SOLIS/Alquiler 88887777', 'out', 'bank-account', 'sinpe-movil'],
    ['EMPRESA EJEMPLO/Factura 100200300', 'in', 'bank-account', 'transfer'],
    ['BNCR/Cargo mensualidad tarjeta', 'out', 'bank-account', 'fee'],
    ['IVA - COMISION', 'out', 'credit-card', 'tax'],
    ['MEMBRESIA ANUAL', 'out', 'credit-card', 'fee'],
    ['AHORRO PROGRAMADO', 'out', 'credit-card', 'other'],
  ] as const)('%s (%s, %s) is %s', (description, direction, product, kind) => {
    expect(ruleKind(description, direction, product)).toBe(kind)
  })

  test('nothing recognised: a purchase (or a refund) on a card, other on an account', () => {
    expect(ruleKind('AUTOMERCADO ESCAZU', 'out', 'credit-card')).toBeUndefined()
    expect(fallbackKind('credit-card', 'out')).toBe('purchase')
    expect(fallbackKind('credit-card', 'in')).toBe('refund')
    expect(fallbackKind('bank-account', 'out')).toBe('other')
  })

  test('counterparty and memo where the row gives them', () => {
    expect(rowParts('TEF DE: ANA MORA SOLIS', 'transfer', 'bank-account')).toEqual({ counterparty: { name: 'ANA MORA SOLIS', organisation: false } })
    expect(rowParts('EMPRESA EJEMPLO S.A. - alquiler marzo', 'transfer', 'bank-account')).toEqual({
      counterparty: { name: 'EMPRESA EJEMPLO S A', organisation: true },
      detail: 'alquiler marzo',
    })
    expect(rowParts('SINPE MOVIL Entradas_Concierto__', 'sinpe-movil', 'bank-account')).toEqual({ detail: 'Entradas Concierto' })
    expect(rowParts('COMISION SALDO MINIMO', 'fee', 'bank-account')).toEqual({ feeConcept: 'min-balance' })
  })
})

describe('readTable', () => {
  const csv = ['Banco Ejemplo', 'Fecha;Detalle;Monto', '01/03/2026;SUPER;-1.000,00', '02/03/2026;SALARIO;5.000,00', ';Total;4.000,00'].join('\n')
  const truth = structureOf({
    header_rows: [1],
    first_data_row: 2,
    last_data_row: 3,
    amounts: [{ kind: 'signed', column: 2, positive: 'in', currency: null }],
    decimal_mark: ',',
    thousands_mark: '.',
    example_kinds: [null, null],
  })

  test('asks once with a masked sample and reads every row', async () => {
    const ask = vi.fn(async (sample: TableSample) => {
      expect(JSON.stringify(sample)).not.toMatch(/1\.000,00|5\.000,00/)
      return truth
    })
    const stages: AiReadStage[] = []
    const statements = await readTable(new File([csv], 'movimientos.csv'), { structure: ask, onStage: (stage) => stages.push(stage), seed: 1 })
    expect(ask).toHaveBeenCalledTimes(1)
    expect(stages).toEqual(['preparing', 'first-reading', 'checking', 'done'])
    expect(statements[0].transactions.map((row) => [row.amount, row.direction, row.kind])).toEqual([
      [1000, 'out', 'other'],
      [5000, 'in', 'payroll'],
    ])
  })

  const titled = (title: string[], rows = ['01/03/2026;SUPER;-1.000,00', '02/03/2026;SALARIO;5.000,00']) => [...title, 'Fecha;Detalle;Monto', ...rows, ';Total;4.000,00'].join('\n')
  const titledTruth = (title: string[], digits: string | null, currency: 'CRC' | 'USD', rows = 2): TableStructure => ({
    ...truth,
    header_rows: [title.length],
    first_data_row: title.length + 1,
    last_data_row: title.length + rows,
    account_last_digits: digits,
    file_currency: currency,
  })

  test('a second file of the same layout reuses the answer, with its own card digits and its own rows', async () => {
    const title = (digits: string) => ['Banco Ejemplo', `Tarjeta ****${digits}`, 'Moneda: Colones']
    const ask = vi.fn(async (): Promise<TableStructure> => ({ ...titledTruth(title('4821'), '4821', 'CRC'), product: 'credit-card' }))
    const first = await readTable(new File([titled(title('4821'))], 'a.csv'), { structure: ask })
    const longer = titled(title('9034'), ['01/03/2026;SUPER;-1.000,00', '02/03/2026;SALARIO;5.000,00', '03/03/2026;PANADERIA;-500,00'])
    const second = await readTable(new File([longer], 'b.csv'), { structure: ask })
    expect(ask).toHaveBeenCalledTimes(1)
    expect(second[0].transactions).toHaveLength(3)
    expect([first[0].accounts[0].id, second[0].accounts[0].id]).toEqual(['cc:other:banco-ejemplo:4821', 'cc:other:banco-ejemplo:9034'])
    expect(second[0].accounts[0].principalCard).toBe('9034')
  })

  test('files of one layout in currencies their titles name come out in their own currencies', async () => {
    const title = (currency: string) => ['Banco Ejemplo', 'Cuenta ****4821', `Moneda: ${currency}`]
    const ask = vi.fn(async (sample: TableSample) => titledTruth(title('x'), '4821', sample.head.flat().includes('Moneda: Dólares') ? 'USD' : 'CRC'))
    const colones = await readTable(new File([titled(title('Colones'))], 'c.csv'), { structure: ask })
    const dollars = await readTable(new File([titled(title('Dólares'))], 'd.csv'), { structure: ask })
    expect(ask).toHaveBeenCalledTimes(2)
    expect([colones[0].transactions[0].currency, dollars[0].transactions[0].currency]).toEqual(['CRC', 'USD'])
  })

  test('a file whose title lacks the digits the first one printed, or whose currency no title names, is asked about on its own', async () => {
    const title = ['Banco Ejemplo', 'Cuenta', 'Moneda: Colones']
    const ask = vi.fn(async (sample: TableSample) => titledTruth(title, sample.head.flat().some((cell) => cell.includes('4821')) ? '4821' : null, 'CRC'))
    await readTable(new File([titled(['Banco Ejemplo', 'Cuenta ****4821', 'Moneda: Colones'])], 'e.csv'), { structure: ask })
    const bare = await readTable(new File([titled(title)], 'f.csv'), { structure: ask })
    expect(ask).toHaveBeenCalledTimes(2)
    expect(bare[0].accounts[0].id).toMatch(/^bank:other:banco-ejemplo:list-[0-9a-f]{8}$/)

    const untitled = vi.fn(async () => ({ ...titledTruth([], null, 'USD'), bank_name: null }))
    await readTable(new File([titled([])], 'g.csv'), { structure: untitled })
    await readTable(new File([titled([])], 'h.csv'), { structure: untitled })
    expect(untitled).toHaveBeenCalledTimes(2)
  })

  test('a first answer that leaves rows unread asks for the second reading and keeps the better one', async () => {
    const ask = vi.fn(async (_: TableSample, options?: { reading?: string }) => (options?.reading === 'second' ? truth : { ...truth, decimal_mark: '.' as const }))
    const stages: AiReadStage[] = []
    const statements = await readTable(new File([csv], 'm.csv'), { structure: ask, onStage: (stage) => stages.push(stage) })
    expect(stages).toContain('second-reading')
    expect(statements[0].transactions).toHaveLength(2)
    expect(statements[0].controls.find((control) => control.label === 'rows')?.actual).toBe(0)
  })

  test('a file with no movements is not a list, without asking', async () => {
    const ask = vi.fn(async () => truth)
    await expect(readTable(new File(['Nombre,Correo\nAna,ana@example.com\n'], 'contactos.csv'), { structure: ask })).rejects.toMatchObject({ code: 'not-a-list' })
    expect(ask).not.toHaveBeenCalled()
  })

  test('the endpoint refusing the sample becomes the page error', async () => {
    const ask = vi.fn(async (): Promise<TableStructure> => {
      throw new TableError('rate-limited')
    })
    const error = await readTable(new File([csv], 'm2.csv'), { structure: ask }).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(AiReadError)
    expect(error).toMatchObject({ code: 'rate-limited' })
  })

  test('an abort rejects with the signal reason', async () => {
    const controller = new AbortController()
    const ask = vi.fn(async () => {
      controller.abort()
      throw controller.signal.reason
    })
    await expect(readTable(new File([csv], 'm3.csv'), { structure: ask, signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' })
  })

  test('an .xlsx with date and number cells, and an HTML table saved as .xls in Latin-1', async () => {
    const sheet = utils.aoa_to_sheet([
      ['Banco Ejemplo'],
      ['Fecha', 'Detalle', 'Débito', 'Crédito'],
      [new Date(2026, 2, 1), 'SUPER', 1000.5, null],
      [new Date(2026, 2, 2), 'SALARIO', null, 5000],
    ])
    const book = utils.book_new()
    utils.book_append_sheet(book, sheet, 'Movimientos')
    const xlsx = new Uint8Array(write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer)
    const xlsxStructure = structureOf({ header_rows: [1], first_data_row: 2, last_data_row: 3 })
    const fromXlsx = await readTable(new File([xlsx], 'movimientos.xlsx'), { structure: async () => xlsxStructure })
    expect(fromXlsx[0].transactions.map((row) => [row.date, row.amount, row.direction])).toEqual([
      ['2026-03-01', 1000.5, 'out'],
      ['2026-03-02', 5000, 'in'],
    ])

    const html = '<html><body><table><tr><td>Banco Ejemplo</td></tr><tr><td>Fecha</td><td>Descripción</td><td>Débito</td><td>Crédito</td></tr>' +
      '<tr><td>01/03/2026</td><td>PANADERÍA</td><td>1.000,50</td><td></td></tr><tr><td>02/03/2026</td><td>SALARIO</td><td></td><td>5.000,00</td></tr></table></body></html>'
    const latin1 = new Uint8Array([...html].map((char) => char.charCodeAt(0)))
    const fromHtml: ParsedStatement[] = await readTable(new File([latin1], 'movimientos.xls'), {
      structure: async () => ({ ...xlsxStructure, decimal_mark: ',', thousands_mark: '.' }),
    })
    expect(fromHtml[0].transactions.map((row) => [row.description, row.amount])).toEqual([
      ['PANADERÍA', 1000.5],
      ['SALARIO', 5000],
    ])
  })
})
