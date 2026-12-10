import { describe, expect, test } from 'vitest'
import type { ParsedStatement } from '../domain/types'
import { parseBankLines } from './bac-account'
import { bcrAccount } from './bcr'
import { bcrAccountStatement } from './bcr.fixtures'
import { bnAccount } from './bn'
import { bnAccountStatement } from './bn.fixtures'
import { credisimanCardStatement } from './credisiman.fixtures'
import { davibankCardStatement } from './davibank.fixtures'
import { daviviendaStatement } from './davivienda.fixtures'
import { bankOldGeneration, cardNewGeneration, sheet } from './fixtures'
import { promericaCard } from './promerica'
import { promericaCardStatement } from './promerica.fixtures'
import { FORMATS, SUPPORTED_BANKS } from './registry'

function reconciled(statement: ParsedStatement) {
  expect(statement.controls.length).toBeGreaterThan(0)
  for (const control of statement.controls) expect(control.actual, `${control.label} ${control.currency}`).toBe(control.expected)
}

describe('registry', () => {
  test('lists the banks with a format, in display order', () => {
    expect(SUPPORTED_BANKS).toEqual(['bac', 'bcr', 'promerica', 'davibank', 'davivienda', 'bn', 'credisiman'])
  })

  test('exactly one format claims each fixture', () => {
    for (const [lines, bank] of [
      [bcrAccountStatement, 'bcr'],
      [promericaCardStatement, 'promerica'],
      [bankOldGeneration, 'bac'],
      [cardNewGeneration, 'bac'],
      [davibankCardStatement('DAVIbank (Costa Rica) S.A.'), 'davibank'],
      [daviviendaStatement(1), 'davivienda'],
      [bnAccountStatement, 'bn'],
      [credisimanCardStatement, 'credisiman'],
    ] as const) {
      expect(FORMATS.filter((format) => format.detect(lines)).map((format) => format.bank)).toEqual([bank])
    }
  })

  test('no format claims an unrelated document', () => {
    const s = sheet()
    s.add([40, 'Factura electrónica'], [300, 'Monto Débito'], [400, 'Monto Crédito'])
    s.add([40, 'Total de compras del periodo'], [300, '1,000.00'])
    expect(FORMATS.filter((format) => format.detect(s.lines))).toEqual([])
  })
})

describe('BAC transfer senders', () => {
  test('incoming transfers carry the named sender; account numbers do not', () => {
    const statement = parseBankLines(bankOldGeneration, 'extracto.pdf')
    expect(statement.transactions.filter((row) => row.counterparty)).toEqual([])
    const named = parseBankLines(
      bankOldGeneration.map((line) =>
        line.text.includes('SINPE_Móvil_Pizza')
          ? { ...line, items: line.items.map((item) => (item.text.startsWith('SINPE') ? { ...item, text: 'TEF DE:MORA SOLIS ANA MARIA SO' } : item)) }
          : line,
      ),
      'extracto.pdf',
    )
    expect(named.transactions.find((row) => row.counterparty)?.counterparty).toEqual({ name: 'MORA SOLIS ANA MARIA', organisation: false })
  })
})

describe('BCR account statement', () => {
  const [statement] = bcrAccount.parse(bcrAccountStatement, 'bcr.pdf')

  test('reads the account, the period and the holder', () => {
    expect(statement).toMatchObject({ bank: 'bcr', kind: 'bank-account', statementDate: '2027-03-31', periodStart: '2027-03-01', holderName: 'MORA SOLIS ANA' })
    expect(statement.accounts).toEqual([
      { id: 'bank:CR05015200001234567890', kind: 'bank-account', label: 'CR05 ···7890', accountNumber: '00101234567', currency: 'CRC' },
    ])
  })

  test('classifies every movement across pages', () => {
    expect(statement.transactions.map((row) => [row.date, row.kind, row.direction, row.amount, row.description, row.card, row.detail, row.counterparty, row.feeConcept])).toEqual([
      ['2027-03-02', 'purchase', 'out', 3500, 'SODA LA ESQUINA', '4321', undefined, undefined, undefined],
      ['2027-03-03', 'purchase', 'out', 1234000, 'FARMACIA DEMO S', '4321', undefined, undefined, undefined],
      ['2027-03-04', 'transfer', 'out', 6000, 'DTR TIEMPOREAL SINPE - Almuerzo_del_viernes__', undefined, 'Almuerzo del viernes', undefined, undefined],
      ['2027-03-05', 'refund', 'in', 500, 'FARMACIA DEMO S', '4321', undefined, undefined, undefined],
      ['2027-03-10', 'transfer', 'in', 150000, 'LUIS PEREZ ROJAS - Alquiler_marzo', undefined, 'Alquiler marzo', { name: 'LUIS PEREZ ROJAS', organisation: false }, undefined],
      ['2027-03-15', 'payroll', 'in', 400000, 'EMPRESA EJEMPLO SOCIEDAD ANONIMA - PLANILLA QUINCENA', undefined, undefined, { name: 'EMPRESA EJEMPLO SOCIEDAD ANONIMA', organisation: true }, undefined],
      ['2027-03-20', 'cash-withdrawal', 'out', 20000, 'RETIRO ATM - CAJERO CENTRAL', '4321', undefined, undefined, undefined],
      ['2027-03-31', 'fee', 'out', 1500, 'COMISION POR SALDO MINIMO', undefined, undefined, undefined, 'min-balance'],
      ['2027-03-31', 'interest', 'in', 0.75, 'INTS GANADOS AHORROS - OFICINA CENTRAL (S)', undefined, undefined, undefined, undefined],
    ])
  })

  test('reconciles debits, credits and the closing balance', () => {
    expect(statement.controls.map((control) => control.label)).toEqual(['debits', 'credits', 'balance'])
    reconciled(statement)
  })

  test('a missing row is reported, not accepted', () => {
    const [short] = bcrAccount.parse(bcrAccountStatement.filter((line) => !line.text.includes('SODA LA ESQUINA')), 'bcr.pdf')
    expect(short.controls.filter((control) => control.expected !== control.actual).map((control) => control.label)).toEqual(['debits', 'balance'])
  })
})

describe('Promerica card statement', () => {
  const [statement] = promericaCard.parse(promericaCardStatement, 'promerica.pdf')

  test('reads the account, the cut, the period, the holder and the points box', () => {
    expect(statement).toMatchObject({ bank: 'promerica', kind: 'credit-card', statementDate: '2027-03-15', periodStart: '2027-02-16', holderName: 'MORA SOLIS ANA' })
    expect(statement.accounts).toEqual([
      { id: 'cc:promerica:4321', kind: 'credit-card', label: 'MASTERCARD ···1111', brand: 'MASTERCARD', principalCard: '1111' },
    ])
    expect(statement.loyalty).toEqual([{ accountId: 'cc:promerica:4321', plan: 'PUNTOS DEMO', balance: 1250, lateDeduction: 0 }])
  })

  test('classifies payments, purchases by card and cardholder, the bank’s own savings plan and a promotional credit, interest, fees and voluntary products', () => {
    expect(statement.transactions.map((row) => [row.kind, row.direction, row.currency, row.amount, row.card, row.cardholder, row.place, row.interestConcept, row.feeConcept])).toEqual([
      ['card-payment', 'in', 'CRC', 91500, undefined, undefined, undefined, undefined, undefined],
      ['card-payment', 'in', 'USD', 20, undefined, undefined, undefined, undefined, undefined],
      ['purchase', 'out', 'USD', 40, '1111', 'MORA SOLIS ANA', 'SEATTLE USA', undefined, undefined],
      ['tax', 'out', 'USD', 5.2, '1111', 'MORA SOLIS ANA', 'San Jose CRI', undefined, undefined],
      ['purchase', 'out', 'CRC', 1234567.89, '2222', 'PEREZ ROJAS LUIS', 'HEREDIA CRI', undefined, undefined],
      ['other', 'out', 'CRC', 50000, undefined, 'MORA SOLIS ANA', 'San Jose CRI', undefined, undefined],
      ['points-redemption', 'in', 'CRC', 2000, undefined, 'MORA SOLIS ANA', 'San Jose CRI', undefined, undefined],
      ['interest', 'out', 'CRC', 3000, undefined, undefined, undefined, 'charged', undefined],
      ['interest', 'out', 'CRC', 2500, undefined, undefined, undefined, 'provisional', undefined],
      ['interest', 'out', 'USD', 1.25, undefined, undefined, undefined, 'provisional', undefined],
      ['interest', 'in', 'CRC', 1500, undefined, undefined, undefined, 'provisional-reversal', undefined],
      ['fee', 'out', 'CRC', 800, undefined, undefined, 'SAN JOSE CRI', undefined, 'other'],
      ['other', 'out', 'CRC', 3000, undefined, undefined, 'SAN JOSE CRI', undefined, undefined],
    ])
    expect(statement.transactions.filter((row) => row.kind === 'interest').every((row) => row.date === '2027-03-15')).toBe(true)
  })

  test('reconciles purchases and payments per currency', () => {
    expect(statement.controls.map((control) => `${control.label} ${control.currency}`)).toEqual(['purchases CRC', 'purchases USD', 'payments CRC', 'payments USD'])
    reconciled(statement)
  })
})

describe('Banco Nacional account statement', () => {
  const [statement] = bnAccount.parse(bnAccountStatement, 'bn.pdf')

  test('reads the account, the period across the year end and the holder', () => {
    expect(statement).toMatchObject({ bank: 'bn', kind: 'bank-account', statementDate: '2027-01-15', periodStart: '2026-12-16', holderName: 'ANA MORA SOLIS' })
    expect(statement.accounts).toEqual([
      { id: 'bank:CR05015100010012345678', kind: 'bank-account', label: 'CR05 ···5678', currency: 'CRC', accountNumber: '100010000123456' },
    ])
  })

  test('classifies every movement, with the purchase date a row prints', () => {
    expect(statement.transactions.map((row) => [row.date, row.kind, row.direction, row.amount, row.description, row.place, row.detail, row.counterparty, row.feeConcept])).toEqual([
      ['2026-12-16', 'fee', 'out', 500, 'BNCR/Cargo mensualidad anualidad tarj 12 CRC', undefined, undefined, undefined, 'annual-fee'],
      ['2026-12-18', 'transfer', 'in', 20000, 'ANA MORA SOLIS/SIN DESCRIPCION', undefined, undefined, { name: 'ANA MORA SOLIS', organisation: false }, undefined],
      ['2026-12-19', 'purchase', 'out', 5250.5, 'SUPER DE PRUEBA SAN JOSE', 'CR', undefined, undefined, undefined],
      ['2026-12-28', 'sinpe-movil', 'out', 3000, 'BNCR/Pizza viernes 88887777', undefined, 'Pizza viernes', undefined, undefined],
      ['2027-01-02', 'payroll', 'in', 250000, 'EMPRESA EJEMPLO S.A./PLANILLA QUINCENA', undefined, 'PLANILLA QUINCENA', { name: 'EMPRESA EJEMPLO S A', organisation: true }, undefined],
      ['2027-01-03', 'transfer', 'out', 150000, '02-01-27 LUIS PEREZ ROJAS/PAGO alquiler 123456789012-', undefined, 'PAGO alquiler', { name: 'LUIS PEREZ ROJAS', organisation: false }, undefined],
      ['2027-01-05', 'sinpe-movil', 'out', 4000, 'TIENDA DEMO SAN/regalo cumple 87776666', undefined, 'regalo cumple', { name: 'TIENDA DEMO SAN', organisation: false }, undefined],
      ['2027-01-05', 'purchase', 'out', 12, 'APP DEMO.COM 800-555-0000', 'US', undefined, undefined, undefined],
      ['2027-01-15', 'interest', 'in', 1.25, '15-01-27 BNCR/INTERESES GANADOS EN SU CUENTA DE AHORRO', undefined, undefined, undefined, undefined],
    ])
  })

  test('reconciles debits, credits, the closing balance and every daily balance', () => {
    expect(statement.controls.map((control) => control.label)).toEqual(['debits', 'credits', 'balance'])
    reconciled(statement)
  })

  test('a daily balance that disagrees with the movements is reported', () => {
    const tampered = bnAccountStatement.map((line) =>
      line.text.includes('SUPER DE PRUEBA') ? { ...line, items: line.items.map((item) => (item.text === '114,249.50' ? { ...item, text: '114,250.50' } : item)) } : line,
    )
    const [read] = bnAccount.parse(tampered, 'bn.pdf')
    expect(read.controls.filter((control) => control.expected !== control.actual)).toEqual([
      { accountId: 'bank:CR05015100010012345678', label: 'balance', currency: 'CRC', expected: 114250.5, actual: 114249.5 },
    ])
  })

  test('a Banco Nacional document without this table, such as a card statement, is not claimed', () => {
    const card = bnAccountStatement.map((line) => (line.text.startsWith('FECHA') ? { ...line, items: line.items.filter((item) => item.text !== 'SALDO DIARIO') } : line))
    expect(FORMATS.filter((format) => format.detect(card))).toEqual([])
  })
})
