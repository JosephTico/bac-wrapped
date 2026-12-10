/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import type { ParsedStatement, StatementError, Transaction } from '../domain/types'
import { parseBankLines } from './bac-account'
import { parseCardLines } from './bac-card'
import { bankCharges, bankNewGeneration, bankOldGeneration, bankOtherBanks, cardCharges, cardHolders, cardNewGeneration, cardOldGeneration } from './fixtures'
import { excludeCardholders, listCardholders, mergeStatements, parseStatementFile } from './index'

const pick = (transaction: Transaction) => {
  const { id: _id, ...rest } = transaction
  return rest
}

function expectReconciled(statement: ParsedStatement) {
  expect(statement.controls.length).toBeGreaterThan(0)
  for (const control of statement.controls) expect(control.actual, `${control.accountId} ${control.label} ${control.currency}`).toBe(control.expected)
}

describe('credit card statements', () => {
  const statement = parseCardLines(cardNewGeneration, 'nuevo.pdf')

  test('reads one account per account number, labelled with the principal card', () => {
    expect(statement).toMatchObject({ kind: 'credit-card', statementDate: '2026-12-06', periodStart: '2026-11-07', holderName: 'ANA PRUEBA SOLANO' })
    expect(statement.accounts).toEqual([
      { id: 'cc:1111', kind: 'credit-card', label: 'VISA ···2222', brand: 'VISA', loyaltyPlan: 'MILLAS DEMO', principalCard: '2222' },
      { id: 'cc:8888', kind: 'credit-card', label: 'AMEX ···7777', brand: 'AMEX', loyaltyPlan: 'PUNTOS DEMO', principalCard: '7777' },
    ])
  })

  test('classifies every section and attributes additional cards to the account', () => {
    expect(statement.transactions.map(pick)).toEqual([
      { accountId: 'cc:1111', date: '2026-11-16', description: 'PAGO RECIBIDO...001', currency: 'CRC', amount: 10250.5, direction: 'in', kind: 'card-payment', reference: '9000000000001', card: '2222', cardholder: 'ANA /' },
      { accountId: 'cc:1111', date: '2026-11-16', description: 'PAGO RECIBIDO...001', currency: 'USD', amount: 40.25, direction: 'in', kind: 'card-payment', reference: '9000000000001', card: '2222', cardholder: 'ANA /' },
      { accountId: 'cc:1111', date: '2026-11-07', description: 'CAFE INVENTADO_ SAN', place: 'JOSE_ CRI', currency: 'CRC', amount: 3500, direction: 'out', kind: 'purchase', reference: '110899000001', card: '2222', cardholder: 'ANA /' },
      { accountId: 'cc:1111', date: '2026-11-13', description: 'TIENDA FICTICIA', place: 'BOGOTA', currency: 'USD', amount: 25.1, direction: 'out', kind: 'purchase', reference: '111499000001', card: '2222', cardholder: 'ANA /' },
      { accountId: 'cc:1111', date: '2026-11-14', description: 'TIENDA FICTICIA', place: 'BOGOTA', currency: 'USD', amount: 5.1, direction: 'in', kind: 'refund', reference: '111599000001', card: '2222', cardholder: 'ANA /' },
      { accountId: 'cc:1111', date: '2026-11-19', description: 'SUPER DE PRUEBA_ ALA', place: 'JUELA_ CRI', currency: 'CRC', amount: 1234000, direction: 'out', kind: 'purchase', reference: '112099000001', card: '3333', cardholder: 'LUIS /' },
      { accountId: 'cc:1111', date: '2026-11-20', description: 'SERVICIO SIN LUGAR 0001', place: undefined, currency: 'USD', amount: 0.99, direction: 'out', kind: 'purchase', reference: '112099000002', card: '3333', cardholder: 'LUIS /' },
      { accountId: 'cc:1111', date: '2026-12-06', description: 'Monto por intereses corrientes del periodo actual', currency: 'USD', amount: 1.5, direction: 'out', kind: 'interest', interestConcept: 'provisional' },
      { accountId: 'cc:1111', date: '2026-12-06', description: 'Reversión de intereses corrientes del periodo anterior', currency: 'CRC', amount: 250.5, direction: 'in', kind: 'interest', interestConcept: 'provisional-reversal' },
      { accountId: 'cc:1111', date: '2026-11-18', description: 'IVA -TIENDA FICTICIA BOG', place: 'OTA', currency: 'USD', amount: 3.26, direction: 'out', kind: 'tax', reference: '1121101000001', card: '2222', cardholder: 'ANA /' },
      { accountId: 'cc:1111', date: '2026-11-19', description: 'CARGO POR REPOSICION', place: undefined, currency: 'CRC', amount: 2000, direction: 'out', kind: 'fee', reference: '1122101000001', card: '2222', cardholder: 'ANA /', feeConcept: 'other' },
    ])
  })

  test('reconciles purchases and payments per currency', () => {
    expect(statement.controls).toEqual([
      { accountId: 'cc:1111', label: 'purchases', currency: 'CRC', expected: 1237500, actual: 1237500 },
      { accountId: 'cc:1111', label: 'purchases', currency: 'USD', expected: 20.99, actual: 20.99 },
      { accountId: 'cc:1111', label: 'payments', currency: 'CRC', expected: 10250.5, actual: 10250.5 },
      { accountId: 'cc:1111', label: 'payments', currency: 'USD', expected: 40.25, actual: 40.25 },
    ])
  })

  test('older generation: dates carry their own year and an additional cardholder payment stays on the account', () => {
    const old = parseCardLines(cardOldGeneration, 'viejo.pdf')
    expect(old.statementDate).toBe('2026-01-06')
    expect(old.accounts).toEqual([{ id: 'cc:1111', kind: 'credit-card', label: 'VISA ···1111', brand: 'VISA', loyaltyPlan: 'MILLAS DEMO', principalCard: '1111' }])
    expect(old.transactions.map((row) => [row.accountId, row.date, row.kind, row.currency, row.amount, row.direction])).toEqual([
      ['cc:1111', '2025-12-15', 'card-payment', 'USD', 12, 'in'],
      ['cc:1111', '2025-12-09', 'card-payment', 'CRC', 5000, 'in'],
      ['cc:1111', '2025-12-30', 'purchase', 'USD', 60, 'out'],
      ['cc:1111', '2026-01-03', 'purchase', 'CRC', 4200, 'out'],
    ])
    expectReconciled(old)
  })
})

describe('bank account statements', () => {
  test('older generation: several accounts, positional debit/credit, millions without a separator', () => {
    const statement = parseBankLines(bankOldGeneration, 'extracto.pdf')
    expect(statement).toMatchObject({ kind: 'bank-account', statementDate: '2025-12-31', holderName: 'ANA PRUEBA SOLANO' })
    expect(statement.accounts).toEqual([
      { id: 'bank:CR05010200009123456780', kind: 'bank-account', label: 'CR05 ···6780', accountNumber: '912345678', currency: 'CRC' },
      { id: 'bank:CR06010200009876543210', kind: 'bank-account', label: 'CR06 ···3210', accountNumber: '987654321', currency: 'USD' },
    ])
    expect(statement.transactions.map((row) => [row.accountId.slice(-4), row.date, row.kind, row.direction, row.amount, row.detail, row.counterpartyAccount])).toEqual([
      ['6780', '2025-12-01', 'sinpe-movil', 'in', 6000, 'Pizza del viernes', undefined],
      ['6780', '2025-12-03', 'sinpe-movil', 'out', 2500, undefined, undefined],
      ['6780', '2025-12-11', 'transfer', 'out', 1234000, undefined, '912345678'],
      ['6780', '2025-12-15', 'card-payment', 'out', 4000, undefined, undefined],
      ['3210', '2025-12-12', 'payroll', 'in', 2000, undefined, undefined],
    ])
    expectReconciled(statement)
    expect(statement.controls).toHaveLength(4)
  })

  test('newer generation: December row on a January cut, amounts without a leading zero, every concept prefix', () => {
    const statement = parseBankLines(bankNewGeneration, 'estado.pdf')
    expect(statement.statementDate).toBe('2026-01-31')
    expect(statement.transactions.map((row) => [row.date, row.description, row.kind, row.direction, row.amount, row.detail, row.counterpartyAccount])).toEqual([
      ['2025-12-31', 'COMISION SALDO MINIMO/P/ DIC', 'fee', 'out', 0.09, undefined, undefined],
      ['2026-01-02', 'TEF DE: 912345678', 'transfer', 'in', 300, undefined, '912345678'],
      ['2026-01-05', 'DTR SINPE ANA_PRUEBA', 'transfer', 'in', 50, 'ANA PRUEBA', undefined],
      ['2026-01-16', 'Pago: 400000*****72222', 'card-payment', 'out', 12, undefined, undefined],
      ['2026-01-20', 'RET. S/TARJETA ATM *0300000001', 'cash-withdrawal', 'out', 100, undefined, undefined],
      ['2026-01-22', 'CD SINPE BANCO EJEMPLO S.A.', 'transfer', 'out', 100, 'BANCO EJEMPLO S.A.', undefined],
      ['2026-01-30', 'INTERESES', 'interest', 'in', 0.15, undefined, undefined],
      ['2026-01-30', 'II Quincena Enero 2026', 'payroll', 'in', 1000, undefined, undefined],
    ])
    expectReconciled(statement)
  })

  test('payroll from any employer on credits only, never SINPE Móvil; SINPE memos lose phone digits and padding', () => {
    const statement = parseBankLines(bankOtherBanks, 'otros.pdf')
    expect(statement.transactions.map((row) => [row.description, row.kind, row.direction, row.detail])).toEqual([
      ['PLANILLA ACME DEMO S.A.', 'payroll', 'in', undefined],
      ['TEF DE:NÓMINA EMPRESA FICTICIA', 'payroll', 'in', 'NÓMINA EMPRESA FICTICIA'],
      ['Aguinaldo 2026', 'payroll', 'in', undefined],
      ['Pago de salarios Demo', 'payroll', 'in', undefined],
      ['SINPE MOVIL salario_de_mentira', 'sinpe-movil', 'in', 'salario de mentira'],
      ['DTR:Planilla_casa', 'transfer', 'out', 'Planilla casa'],
      ['SINPE_Móvil_Comida-60000000', 'sinpe-movil', 'in', 'Comida'],
      ['SINPE MOVIL PIZZA_AMIGO-600000', 'sinpe-movil', 'out', 'PIZZA AMIGO'],
      ['SINPE MOVIL pan************', 'sinpe-movil', 'out', 'pan'],
      ['SINPE MOVIL Cena_amigos___', 'sinpe-movil', 'out', 'Cena amigos'],
    ])
    expectReconciled(statement)
  })

  test('SINPE memos drop the bank defaults, whole or in front of what the person wrote', () => {
    const memos: Record<string, string> = {
      'SINPE MOVIL salario_de_mentira': 'SINPE MOVIL Sin_descripción',
      'SINPE_Móvil_Comida-60000000': 'SINPE_Móvil_Transferencia_SINP',
      'SINPE MOVIL PIZZA_AMIGO-600000': 'SINPE MOVIL Transferencia_SINPE-Pizza',
      'SINPE MOVIL Cena_amigos___': 'SINPE MOVIL SINPEMOVIL:_Cena_amigos',
    }
    const swap = (text: string) => Object.entries(memos).reduce((out, [from, to]) => out.replace(from, to), text)
    const lines = bankOtherBanks.map((line) => ({ ...line, text: swap(line.text), items: line.items.map((item) => ({ ...item, text: swap(item.text) })) }))
    const statement = parseBankLines(lines, 'otros.pdf')
    expect(statement.transactions.filter((row) => row.kind === 'sinpe-movil').map((row) => row.detail)).toEqual([
      undefined,
      undefined,
      'Pizza',
      'pan',
      'Cena amigos',
    ])
  })
})

describe('card charges and loyalty', () => {
  const statement = parseCardLines(cardCharges, 'febrero.pdf')

  test('reads the loyalty block of every card section', () => {
    expect(statement.loyalty).toEqual([
      { accountId: 'cc:1111', plan: 'MILLAS DEMO PLUS', balance: 1234.56, lateDeduction: 0 },
      { accountId: 'cc:8888', plan: 'PUNTOS DEMO', balance: 0.5, lateDeduction: 12 },
    ])
  })

  test('points redemptions are their own kind and still reconcile against the payments total', () => {
    const payments = statement.transactions.filter((row) => row.kind === 'card-payment' || row.kind === 'points-redemption')
    expect(payments.map((row) => [row.kind, row.direction, row.currency, row.amount])).toEqual([
      ['card-payment', 'in', 'CRC', 20300],
      ['points-redemption', 'in', 'CRC', 5000],
      ['points-redemption', 'in', 'CRC', 700],
    ])
    expectReconciled(statement)
  })

  test('tags every interest line with its concept, dated on the cut date', () => {
    const interest = statement.transactions.filter((row) => row.kind === 'interest')
    expect(interest.map((row) => [row.interestConcept, row.direction, row.amount, row.date])).toEqual([
      ['charged', 'out', 100, '2027-02-06'],
      ['provisional', 'out', 200, '2027-02-06'],
      ['provisional-reversal', 'in', 300, '2027-02-06'],
      ['charged', 'out', 40, '2027-02-06'],
      ['reversal', 'in', 50, '2027-02-06'],
      ['charged', 'out', 60, '2027-02-06'],
      ['late', 'out', 70, '2027-02-06'],
      ['overdue', 'out', 80, '2027-02-06'],
      ['charged', 'out', 90, '2027-02-06'],
    ])
  })

  test('card fees carry a concept; IVA stays tax', () => {
    const charges = statement.transactions.filter((row) => row.kind === 'fee' || row.kind === 'tax')
    expect(charges.map((row) => [row.description, row.kind, row.feeConcept])).toEqual([
      ['CARGO POR ANUALIDAD', 'fee', 'annual-fee'],
      ['IVA -CARGO POR ANUALIDAD', 'tax', undefined],
      ['GESTION DE COBRO', 'fee', 'other'],
    ])
  })

  test('bank charges named as in the fee schedule are fees with a concept; third-party debits are not', () => {
    const bank = parseBankLines(bankCharges, 'cargos.pdf')
    expect(bank.transactions.map((row) => [row.description, row.kind, row.feeConcept])).toEqual([
      ['COMISION POR SALDO MINIMO', 'fee', 'min-balance'],
      ['IVA COMISION SALDO MINIMO', 'fee', 'min-balance'],
      ['CARGO ANUALIDAD TARJETA DEBITO', 'fee', 'annual-fee'],
      ['Membresía cuenta', 'fee', 'annual-fee'],
      ['COMISION RETIRO OTRAS REDES', 'fee', 'atm'],
      ['CARGO POR REIMPRESION ESTADO DE CUENTA', 'fee', 'other'],
      ['CARGO AUTOMATICO GIMNASIO DEMO', 'other', undefined],
      ['CARGO SERVICIO ELECTRICO', 'other', undefined],
      ['RET. S/TARJETA ATM *0300000002', 'cash-withdrawal', undefined],
    ])
    expectReconciled(bank)
  })
})

describe('mergeStatements', () => {
  const older = parseCardLines(cardOldGeneration, 'viejo.pdf')
  const newer = parseCardLines(cardNewGeneration, 'nuevo.pdf')
  const bank = parseBankLines(bankNewGeneration, 'estado.pdf')

  test('drops a statement loaded twice and keeps the newest label of an account', () => {
    const set = mergeStatements([newer, bank, older, { ...newer, fileName: 'copia.pdf' }])
    expect(set.statements.map((statement) => statement.fileName)).toEqual(['nuevo.pdf', 'estado.pdf', 'viejo.pdf'])
    expect(set.accounts.find((account) => account.id === 'cc:1111')?.label).toBe('VISA ···2222')
    expect(set.accounts.map((account) => account.id).sort()).toEqual(['bank:CR06010200009876543210', 'cc:1111', 'cc:8888'])
  })

  test('returns every transaction sorted by date with ids unique across the set', () => {
    const set = mergeStatements([newer, bank, older])
    expect(set.transactions).toHaveLength(newer.transactions.length + bank.transactions.length + older.transactions.length)
    expect(new Set(set.transactions.map((row) => row.id)).size).toBe(set.transactions.length)
    const dates = set.transactions.map((row) => row.date)
    expect(dates).toEqual([...dates].sort())
  })
})

describe('cardholders', () => {
  const january = parseCardLines(cardHolders, 'enero.pdf')
  const december = parseCardLines(cardNewGeneration, 'diciembre.pdf')
  const bank = parseBankLines(bankNewGeneration, 'estado.pdf')

  test('every row of a group carries its card and the name printed beside it; payments borrow the name', () => {
    expect(january.accounts.map((account) => [account.id, account.principalCard])).toEqual([['cc:1111', '2222'], ['cc:8888', '7777']])
    expect(january.transactions.map((row) => [row.accountId, row.kind, row.card, row.cardholder])).toEqual([
      ['cc:1111', 'card-payment', '2222', 'ANA /MORA'],
      ['cc:1111', 'purchase', '2222', 'ANA /MORA'],
      ['cc:1111', 'purchase', '3333', 'LUIS /PE'],
      ['cc:1111', 'purchase', '3333', 'LUIS /PE'],
      ['cc:1111', 'tax', '3333', 'LUIS /PE'],
      ['cc:8888', 'purchase', '7777', 'ANA /MO'],
    ])
    expectReconciled(january)
  })

  test('one person per name across cuts and statements, principals first', () => {
    expect(listCardholders([january])).toEqual([
      { key: 'ANA MORA', name: 'Ana Mora', cards: ['2222', '7777'], principal: true, purchases: 2 },
      { key: 'LUIS PE', name: 'Luis Pe', cards: ['3333'], principal: false, purchases: 2 },
    ])
    // December prints `ANA /` and `LUIS /`: shorter cuts of the same two people.
    expect(listCardholders([december, january, bank])).toEqual([
      { key: 'ANA MORA', name: 'Ana Mora', cards: ['2222', '7777'], principal: true, purchases: 4 },
      { key: 'LUIS PE', name: 'Luis Pe', cards: ['3333'], principal: false, purchases: 4 },
    ])
  })

  test('a short name that fits two people stays its own cardholder', () => {
    const ana = { ...january, transactions: january.transactions.map((row) => (row.card === '3333' ? { ...row, cardholder: 'ANA /LUNA' } : row)) }
    const shortAna = { ...december, transactions: december.transactions.filter((row) => row.cardholder === 'ANA /') }
    expect(listCardholders([ana, shortAna]).map((person) => person.key)).toEqual(['ANA', 'ANA MORA', 'ANA LUNA'])
  })

  test('excluding a cardholder drops exactly their card rows', () => {
    const set = mergeStatements([december, january, bank])
    const without = excludeCardholders(set, ['LUIS PE'])
    const removed = set.transactions.filter((row) => !without.transactions.includes(row))
    expect(removed.map((row) => [row.card, row.cardholder, row.kind, row.amount])).toEqual([
      ['3333', 'LUIS /', 'purchase', 1234000],
      ['3333', 'LUIS /', 'purchase', 0.99],
      ['3333', 'LUIS /PE', 'purchase', 10],
      ['3333', 'LUIS /PE', 'purchase', 5],
      ['3333', 'LUIS /PE', 'tax', 0.65],
    ])
    expect(without.statements).toBe(set.statements)
    expect(excludeCardholders(set, [])).toBe(set)
  })
})

/** Smallest valid PDF with one page drawing `content`; `font` adds Helvetica for text. */
function pdf(content: string, font: boolean): File {
  const resources = font ? '/Resources << /Font << /F1 5 0 R >> >>' : ''
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R ${resources} >>`,
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let body = '%PDF-1.4\n'
  const offsets = objects.map((object, index) => {
    const offset = body.length
    body += `${index + 1} 0 obj\n${object}\nendobj\n`
    return offset
  })
  const xref = body.length
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}`
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return new File([body], 'documento.pdf')
}

/** A text layer long enough not to count as a scan: lines of invented invoice text. */
const invoiceText = Array.from({ length: 12 }, (_, index) => `BT /F1 10 Tf 72 ${720 - index * 14} Td (Factura de ejemplo, linea ${index + 1} de servicios varios) Tj ET`).join('\n')

/** The first bytes of a PNG: enough for the file to be recognised as an image. */
const PNG_HEAD = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d])

describe('parseStatementFile rejections', () => {
  test.each([
    ['not-pdf', undefined, new File(['Notas de la reunión'], 'notas.docx')],
    ['table', 'table', new File(['Fecha,Monto\n2026-01-01,100'], 'movimientos.csv')],
    ['no-text', 'images', pdf('0 0 1 rg 72 72 200 200 re f', false)],
    ['unrecognized', 'text', pdf(invoiceText, true)],
    ['image', 'images', new File([PNG_HEAD], 'foto.png')],
    ['password-protected', undefined, new File([readFileSync(join(import.meta.dirname, 'fixtures/locked.pdf'))], 'bloqueado.pdf')],
  ])('%s', async (code, compat, file) => {
    const error = await parseStatementFile(file).catch((reason: unknown) => reason)
    expect(error).toMatchObject({ name: 'StatementError', code, fileName: file.name })
    expect((error as StatementError).compat).toBe(compat)
  })
})
