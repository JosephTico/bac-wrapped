import { describe, expect, test } from 'vitest'
import type { Extraction, ExtractedRow, ExtractedStatement } from '../../ai/extract-contract'
import type { ParsedStatement } from '../../domain/types'
import { failedControls, mergeStatements } from '../index'
import { checkAnswer, failures } from './checks'
import { drawOnWhite, fitWithin, hasTransparency, planImage, type Painter } from './images'
import { bankOf, mapExtraction } from './map'
import { readWithAi } from './read'
import { layoutPages, maskIdentifiers } from './text'

// Invented statements throughout.

const row = (fields: Partial<ExtractedRow>): ExtractedRow => ({
  date: '2027-03-10',
  amount: 1000,
  currency: 'CRC',
  direction: 'out',
  kind: 'purchase',
  description: 'COMERCIO DEMO',
  counterparty: null,
  memo: null,
  card_last_digits: null,
  place: null,
  account_last_digits: '4821',
  ...fields,
})

const account = (rows: ExtractedRow[], balance: Partial<ExtractedStatement['balances'][number]> = {}): ExtractedStatement => ({
  bank_name: 'Banco Ejemplo de Costa Rica',
  statement_kind: 'bank-account',
  period_start: '2027-03-01',
  period_end: '2027-03-31',
  holder: 'ANA MORA SOLIS',
  balances: [{ account_last_digits: '4821', currency: 'CRC', opening_balance: 10_000, closing_balance: 359_000, total_out: 1_000, total_in: 350_000, ...balance }],
  rows,
})

const accountRows = [
  row({ date: '2027-03-15', amount: 350_000, direction: 'in', kind: 'payroll', description: 'PLANILLA EMPRESA EJEMPLO SA', counterparty: 'EMPRESA EJEMPLO SA' }),
  row({ date: '2027-03-18', amount: 1_000, kind: 'sinpe-movil', description: 'SINPE MOVIL LUIS VEGA Almuerzo', counterparty: 'Luis Vega', memo: 'Almuerzo' }),
]

const extraction = (statements: ExtractedStatement[], dropped = 0): Extraction => ({
  statements,
  reading: 'first',
  compact: false,
  dropped: { rows: dropped, balances: 0, statements: 0 },
})

describe('layout text and masking', () => {
  test('keeps column positions and one block per page', () => {
    const pages = layoutPages([
      { page: 1, items: [{ text: 'FECHA', x: 42 }, { text: 'MONTO', x: 420 }] },
      { page: 1, items: [{ text: '01/03', x: 42 }, { text: '1,000.00', x: 420 }] },
      { page: 2, items: [{ text: 'Total', x: 42 }] },
    ])
    expect(pages).toHaveLength(2)
    expect(pages[0].split('\n')[1].indexOf('1,000.00')).toBe(pages[0].split('\n')[0].indexOf('MONTO'))
  })

  test('masks identifiers and keeps names, amounts and dates', () => {
    const { text, replacements } = maskIdentifiers('ANA MORA CR05 0151 0001 0012 3456 78 ana@example.com 8888-7777 cédula 112340567 2027-03-01 1,234,567.89 ************4321')
    expect(text).toBe('ANA MORA ···5678 [email] [phone] cédula ···0567 2027-03-01 1,234,567.89 ···4321')
    expect(replacements).toBe(5)
  })
})

describe('mapping an answer', () => {
  test('an account of an unknown bank: ids without an IBAN, counterparty, memo, kinds', () => {
    const [statement] = mapExtraction(extraction([account(accountRows)]), 'estado.pdf')
    expect(statement).toMatchObject({ bank: 'other', bankName: 'Banco Ejemplo de Costa Rica', readWithAi: true, kind: 'bank-account', statementDate: '2027-03-31', periodStart: '2027-03-01', holderName: 'ANA MORA SOLIS' })
    expect(statement.accounts).toEqual([{ id: 'bank:other:banco-ejemplo-de-costa-rica:4821', kind: 'bank-account', label: 'CUENTA ···4821', currency: 'CRC' }])
    expect(statement.transactions.map((tx) => [tx.kind, tx.direction, tx.counterparty, tx.detail])).toEqual([
      ['payroll', 'in', { name: 'EMPRESA EJEMPLO SA', organisation: true }, undefined],
      ['sinpe-movil', 'out', { name: 'LUIS VEGA', organisation: false }, 'Almuerzo'],
    ])
    expect(failedControls(statement)).toEqual([])
  })

  test('a known bank keeps its id: a Banco Nacional card statement is `bn`', () => {
    expect(bankOf('Banco Nacional de Costa Rica')).toBe('bn')
    expect(bankOf('BANCO DE COSTA RICA')).toBe('bcr')
    expect(bankOf('BAC Credomatic')).toBe('bac')
    expect(bankOf('Banco Ejemplo')).toBe('other')
    const card: ExtractedStatement = {
      ...account([row({ card_last_digits: '9034', place: 'ESCAZU', account_last_digits: '9034' })], { account_last_digits: '9034', opening_balance: null, closing_balance: null, total_out: 1_000, total_in: null }),
      bank_name: 'Banco Nacional de Costa Rica',
      statement_kind: 'credit-card',
    }
    const [statement] = mapExtraction(extraction([card]), 'tarjeta.pdf')
    expect(statement.bank).toBe('bn')
    expect(statement.accounts[0].id).toBe('cc:bn:9034')
    expect(statement.transactions[0]).toMatchObject({ card: '9034', place: 'ESCAZU', kind: 'purchase' })
    expect(failedControls(statement)).toEqual([])
  })

  test('not a statement: kind other, or no rows and no figures', () => {
    expect(mapExtraction(extraction([{ ...account([]), statement_kind: 'other' }]), 'x.pdf')).toEqual([])
    expect(mapExtraction(extraction([account([], { opening_balance: null, closing_balance: null, total_out: null, total_in: null })]), 'x.pdf')).toEqual([])
  })
})

describe('checks', () => {
  test('an account: a missing row fails debits and balance', () => {
    expect(failures(checkAnswer([account(accountRows)]))).toBe(0)
    const missing = checkAnswer([account(accountRows.slice(0, 1))])[0].filter((check) => check.expected !== check.actual)
    expect(missing.map((check) => check.label)).toEqual(['debits', 'balance'])
  })

  test('a card: the purchases total nets the section refunds or adds the IVA, whichever the statement prints', () => {
    const card = (totalOut: number): ExtractedStatement => ({
      ...account(
        [
          row({ amount: 5_000 }),
          row({ amount: 500, kind: 'tax' }),
          row({ amount: 1_000, direction: 'in', kind: 'refund' }),
          row({ amount: 200, kind: 'interest', date: '2027-03-31' }),
          row({ amount: 3_000, direction: 'in', kind: 'card-payment' }),
        ],
        { opening_balance: 9_999, closing_balance: 1, total_out: totalOut, total_in: 3_000 },
      ),
      statement_kind: 'credit-card',
    })
    expect(failures(checkAnswer([card(4_000)]))).toBe(0)
    expect(failures(checkAnswer([card(4_500)]))).toBe(0)
    expect(failures(checkAnswer([card(4_200)]))).toBe(1)
  })

  test('a date outside the period, dropped rows and an answer with no figure fail', () => {
    const late = checkAnswer([account([...accountRows, row({ date: '2027-05-02', amount: 1 })], { total_out: 1_001, closing_balance: 358_999 })])
    expect(late[0].filter((check) => check.expected !== check.actual).map((check) => check.label)).toEqual(['dates'])
    expect(failures(checkAnswer([account(accountRows)], 2))).toBe(1)
    expect(failures(checkAnswer([account(accountRows, { opening_balance: null, closing_balance: null, total_out: null, total_in: null })]))).toBe(1)
  })
})

describe('normalising a reading', () => {
  const card = (rows: ExtractedRow[], totals: { CRC: number; USD?: number }): ExtractedStatement => ({
    ...account(rows),
    statement_kind: 'credit-card',
    balances: (['CRC', 'USD'] as const).flatMap((currency) =>
      totals[currency] === undefined ? [] : [{ account_last_digits: '4821', currency, opening_balance: null, closing_balance: null, total_out: null, total_in: totals[currency] }],
    ),
  })
  const pay = (fields: Partial<ExtractedRow>) => row({ direction: 'in', kind: 'card-payment', description: 'PAGO RECIBIDO', card_last_digits: '1234', ...fields })
  const interestPart = (fields: Partial<ExtractedRow>) => pay({ kind: 'interest', ...fields })
  const payments = (statements: ParsedStatement[]) =>
    statements.flatMap((statement) => statement.transactions).filter((transaction) => transaction.direction === 'in').map((transaction) => `${transaction.kind} ${transaction.date} ${transaction.amount} ${transaction.currency}`)

  test('a payment printed split in two is one payment, in both currencies, and the printed total passes as either column', () => {
    const rows = [pay({ amount: 60_000 }), interestPart({ amount: 2_500 }), pay({ amount: 100, currency: 'USD' }), interestPart({ amount: 4.35, currency: 'USD' })]
    for (const printed of [{ CRC: 62_500, USD: 104.35 }, { CRC: 60_000, USD: 100 }]) {
      const statements = mapExtraction(extraction([card(rows, printed)]), 'estado.pdf')
      expect(payments(statements)).toEqual(['card-payment 2027-03-10 62500 CRC', 'card-payment 2027-03-10 104.35 USD'])
      expect(statements.flatMap(failedControls)).toEqual([])
    }
  })

  test("an interest reversal stays when it is not the payment's next row of the same date and card", () => {
    const rows = [
      pay({ amount: 60_000 }),
      interestPart({ amount: 1_800, date: '2027-03-31', description: 'REVERSION DE INTERESES' }),
      pay({ amount: 20_000, date: '2027-03-20' }),
      row({ amount: 3_000, date: '2027-03-20' }),
      interestPart({ amount: 900, date: '2027-03-20', description: 'REVERSION DE INTERESES' }),
      pay({ amount: 5_000, date: '2027-03-25' }),
      interestPart({ amount: 700, date: '2027-03-25', card_last_digits: '9876' }),
    ]
    expect(payments(mapExtraction(extraction([card(rows, { CRC: 85_000 })]), 'estado.pdf'))).toEqual([
      'card-payment 2027-03-10 60000 CRC',
      'interest 2027-03-31 1800 CRC',
      'card-payment 2027-03-20 20000 CRC',
      'interest 2027-03-20 900 CRC',
      'card-payment 2027-03-25 5000 CRC',
      'interest 2027-03-25 700 CRC',
    ])
  })

  test("Davivienda's copy of the interest reversal in its payments table is dropped; the interest section's stays", () => {
    const rows = [
      pay({ amount: 40_000, date: '2027-03-08' }),
      interestPart({ amount: 1_200, date: '2027-03-31', description: 'REV. INTERES CORRIENTE PERIODO' }),
      row({ amount: 3_000, date: '2027-03-12' }),
      interestPart({ amount: 1_200, date: '2027-04-01', description: 'REVERSION DE INTERESES CORRIENTES' }),
    ]
    expect(payments(mapExtraction(extraction([card(rows, { CRC: 40_000 })]), 'estado.pdf'))).toEqual(['card-payment 2027-03-08 40000 CRC', 'interest 2027-04-01 1200 CRC'])
    const sectionAfterPayment = [interestPart({ amount: 1_200, date: '2027-03-31' }), pay({ amount: 40_000, date: '2027-03-08' }), interestPart({ amount: 1_200, date: '2027-04-01' })]
    expect(payments(mapExtraction(extraction([card(sectionAfterPayment, { CRC: 40_000 })]), 'estado.pdf'))).toHaveLength(3)
  })

  test('two payments on one day stay two', () => {
    const statements = mapExtraction(extraction([card([pay({ amount: 15_000 }), pay({ amount: 500 })], { CRC: 15_500 })]), 'estado.pdf')
    expect(payments(statements)).toEqual(['card-payment 2027-03-10 15000 CRC', 'card-payment 2027-03-10 500 CRC'])
    expect(statements.flatMap(failedControls)).toEqual([])
  })

  test('a split the merge cannot see fails the payments check instead of passing as two rows', () => {
    const rows = [pay({ amount: 60_000 }), interestPart({ amount: 2_500, date: '2027-03-11' })]
    const [statement] = mapExtraction(extraction([card(rows, { CRC: 62_500 })]), 'estado.pdf')
    expect(failedControls(statement).map((control) => control.label)).toEqual(['payments'])
  })

  test('a debit-card purchase is dated by the purchase date at the start of its description', () => {
    const rows = [
      row({ date: '2027-03-17', description: '14-03-27 SUPER DEMO' }),
      row({ date: '2027-03-17', amount: 200, direction: 'in', kind: 'refund', description: '15/03/27 SUPER DEMO' }),
      row({ date: '2027-03-17', kind: 'transfer', description: '14-03-27 LUIS VEGA/ALQUILER' }),
      row({ date: '2027-03-17', description: '15-03-27 ANA MORA/PRESTAMO' }),
      row({ date: '2027-03-17', description: '19-03-27 FECHA POSTERIOR' }),
      row({ date: '2027-03-17', description: '01-01-27 FECHA LEJANA' }),
    ]
    const [statement] = mapExtraction(extraction([account(rows)]), 'estado.pdf')
    expect(statement.transactions.map((transaction) => `${transaction.date} ${transaction.description}`)).toEqual([
      '2027-03-14 SUPER DEMO',
      '2027-03-15 SUPER DEMO',
      '2027-03-17 14-03-27 LUIS VEGA/ALQUILER',
      '2027-03-17 15-03-27 ANA MORA/PRESTAMO',
      '2027-03-17 19-03-27 FECHA POSTERIOR',
      '2027-03-17 01-01-27 FECHA LEJANA',
    ])
  })
})

describe('readWithAi', () => {
  const file = () => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'foto.jpg', { type: 'image/jpeg' })

  test('an image the browser cannot decode is refused before any call', async () => {
    let calls = 0
    const extract = async () => {
      calls++
      return extraction([])
    }
    await expect(readWithAi(file(), { extract })).rejects.toMatchObject({ name: 'AiReadError', code: 'unreadable-image' })
    expect(calls).toBe(0)
  })

  test('the image size math: within a 150 dpi letter page, never enlarged', () => {
    expect(fitWithin(2550, 3300)).toEqual({ width: 1275, height: 1650 })
    expect(fitWithin(3300, 2550)).toEqual({ width: 1650, height: 1275 })
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 })
  })

  test('which images are redrawn onto white: every transparent PNG or WebP, and anything too large', () => {
    const chunk = (type: string, data: number[]) => [0, 0, 0, data.length, ...[...type].map((c) => c.charCodeAt(0)), ...data, 0, 0, 0, 0]
    const png = (colourType: number, ...chunks: number[][]) =>
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', [0, 0, 0, 1, 0, 0, 0, 1, 8, colourType, 0, 0, 0]), ...chunks.flat()])
    const webp = (chunkType: string, header: number[]) => new Uint8Array([...[...'RIFF'].map((c) => c.charCodeAt(0)), 0, 0, 0, 0, ...[...'WEBP'].map((c) => c.charCodeAt(0)), ...[...chunkType].map((c) => c.charCodeAt(0)), 0, 0, 0, 0, ...header, ...Array(10).fill(0)])
    expect(hasTransparency(png(6, chunk('IDAT', [0])), 'image/png')).toBe(true)
    expect(hasTransparency(png(4, chunk('IDAT', [0])), 'image/png')).toBe(true)
    expect(hasTransparency(png(2, chunk('tRNS', [0, 0]), chunk('IDAT', [0])), 'image/png')).toBe(true)
    expect(hasTransparency(png(2, chunk('IDAT', [0])), 'image/png')).toBe(false)
    expect(hasTransparency(webp('VP8X', [0x10, 0, 0, 0]), 'image/webp')).toBe(true)
    expect(hasTransparency(webp('VP8X', [0, 0, 0, 0]), 'image/webp')).toBe(false)
    expect(hasTransparency(webp('VP8L', [0x2f, 0, 0, 0, 0x10]), 'image/webp')).toBe(true)
    expect(hasTransparency(webp('VP8L', [0x2f, 0, 0, 0, 0]), 'image/webp')).toBe(false)
    expect(hasTransparency(webp('VP8 ', [0, 0, 0, 0]), 'image/webp')).toBe(false)

    const limit = 1_500_000
    expect(planImage('image/jpeg', false, 1000, 1200, 400_000, limit)).toEqual({ action: 'as-is' })
    expect(planImage('image/png', false, 1000, 1200, 400_000, limit)).toEqual({ action: 'as-is' })
    expect(planImage('image/png', true, 1000, 1200, 400_000, limit)).toEqual({ action: 'redraw', size: { width: 1000, height: 1200 }, format: 'image/png' })
    expect(planImage('image/webp', true, 2550, 3300, 400_000, limit)).toEqual({ action: 'redraw', size: { width: 1275, height: 1650 }, format: 'image/webp' })
    expect(planImage('image/png', false, 2550, 3300, 400_000, limit)).toEqual({ action: 'redraw', size: { width: 1275, height: 1650 }, format: 'image/jpeg' })
    expect(planImage('image/jpeg', false, 1000, 1200, 2_000_000, limit)).toEqual({ action: 'redraw', size: { width: 1000, height: 1200 }, format: 'image/jpeg' })
  })

  test('a scaled image is drawn on a white page, so a transparent PNG does not turn black', () => {
    const calls: string[] = []
    const painter: Painter = {
      set fillStyle(value: string | CanvasGradient | CanvasPattern) {
        calls.push(`fillStyle ${String(value)}`)
      },
      get fillStyle() {
        return ''
      },
      fillRect: (x, y, width, height) => calls.push(`fillRect ${x} ${y} ${width} ${height}`),
      drawImage: (_image, x, y, width, height) => calls.push(`drawImage ${x} ${y} ${width} ${height}`),
    }
    drawOnWhite(painter, {} as CanvasImageSource, { width: 1275, height: 1650 })
    expect(calls).toEqual(['fillStyle #fff', 'fillRect 0 0 1275 1650', 'drawImage 0 0 1275 1650'])
  })
})

describe('merging', () => {
  test('a statement read with AI does not double one a parser read', () => {
    const parsed: ParsedStatement = {
      fileName: 'estado.pdf',
      bank: 'davivienda',
      kind: 'bank-account',
      statementDate: '2027-03-31',
      accounts: [{ id: 'bank:CR05000000000000004821', kind: 'bank-account', label: 'CR05 ···4821' }],
      transactions: [{ id: 't1', accountId: 'bank:CR05000000000000004821', date: '2027-03-15', description: 'X', currency: 'CRC', amount: 1, direction: 'in', kind: 'other' }],
      controls: [],
    }
    const [read] = mapExtraction(extraction([{ ...account(accountRows), bank_name: 'Banco Davivienda (Costa Rica) S.A.' }]), 'copia.pdf')
    expect(read.bank).toBe('davivienda')
    const set = mergeStatements([parsed, read, { ...read, fileName: 'otra-copia.pdf' }])
    expect(set.statements).toEqual([parsed])
    expect(set.transactions).toHaveLength(1)
  })
})
