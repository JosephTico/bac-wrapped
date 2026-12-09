import { describe, expect, test } from 'vitest'
import type { Transaction } from '../domain/types'
import { davibankCardStatement } from './davibank.fixtures'
import { davivienda } from './davivienda'
import { daviviendaStatement } from './davivienda.fixtures'
import { bankNewGeneration, cardNewGeneration } from './fixtures'
import { failedControls, mergeStatements } from './index'

const pick = ({ id: _id, ...rest }: Transaction) => rest

describe('Davivienda consolidated statements', () => {
  const statements = davivienda.parse(daviviendaStatement(3), 'maestra.pdf')
  const [card, colones, dollars] = statements

  test('splits the file into a card statement and one statement per savings account', () => {
    expect(statements.map((statement) => [statement.kind, statement.statementDate, statement.periodStart, statement.holderName])).toEqual([
      ['credit-card', '2026-03-01', '2026-02-02', 'ANA MORA SOLIS'],
      ['bank-account', '2026-03-01', '2026-02-02', 'ANA MORA SOLIS'],
      ['bank-account', '2026-03-01', '2026-02-02', 'ANA MORA SOLIS'],
    ])
    expect(statements.every((statement) => statement.bank === 'davivienda')).toBe(true)
    expect(card.accounts).toEqual([{ id: 'cc:davivienda:1234', kind: 'credit-card', label: 'MASTERCARD ···1234', principalCard: '1234', brand: 'MASTERCARD' }])
    expect(colones.accounts).toEqual([
      { id: 'bank:CR05000000000000000011', kind: 'bank-account', label: 'CR05 ···0011', currency: 'CRC', accountNumber: '00000000001' },
    ])
    expect(dollars.accounts).toEqual([
      { id: 'bank:CR05000000000000000022', kind: 'bank-account', label: 'CR05 ···0022', currency: 'USD', accountNumber: '00000000002' },
    ])
  })

  test('card: payments, purchases across a page break, and interest by concept; the interest reversal is read once', () => {
    const ana = { accountId: 'cc:davivienda:1234', card: '1234', cardholder: 'ANA MORA S' }
    const interest = { accountId: 'cc:davivienda:1234', date: '2026-03-01', currency: 'CRC', kind: 'interest' }
    expect(card.transactions.map(pick)).toEqual([
      { ...ana, date: '2026-02-10', description: 'ABONO A SU CUENTA .... GRACIAS; 10,150.00', currency: 'CRC', amount: 10150, direction: 'in', kind: 'card-payment' },
      { ...ana, date: '2026-02-05', description: 'TIENDA INVENTADA (1', place: 'SAN JOSE, CRI', currency: 'CRC', amount: 2500, direction: 'out', kind: 'purchase' },
      { ...ana, date: '2026-03-01', description: 'Tienda Web (99', place: 'San Jose, CRC', currency: 'CRC', amount: 1250.5, direction: 'out', kind: 'purchase' },
      { ...ana, date: '2026-02-20', description: 'APP DE PRUEBA', place: 'MIAMI, USA', currency: 'USD', amount: 12, direction: 'out', kind: 'purchase' },
      { ...interest, description: 'Monto por intereses corrientes del periodo actual', amount: 95.4, direction: 'out', interestConcept: 'provisional' },
      { ...interest, description: 'Reversión de intereses corrientes del periodo anterior', amount: 150, direction: 'in', interestConcept: 'provisional-reversal' },
      { ...interest, description: 'Monto por intereses corrientes de periodos anteriores', amount: 150, direction: 'out', interestConcept: 'charged' },
    ])
    expect(card.controls).toEqual([
      { accountId: 'cc:davivienda:1234', label: 'purchases', currency: 'CRC', expected: 3750.5, actual: 3750.5 },
      { accountId: 'cc:davivienda:1234', label: 'purchases', currency: 'USD', expected: 12, actual: 12 },
      { accountId: 'cc:davivienda:1234', label: 'payments', currency: 'CRC', expected: 10300, actual: 10300 },
      { accountId: 'cc:davivienda:1234', label: 'payments', currency: 'USD', expected: 0, actual: 0 },
    ])
  })

  test('savings: SINPE transfers with memo and sender, card payment, fee and transfer, joined across wrapped rows', () => {
    const account = { accountId: 'bank:CR05000000000000000011', currency: 'CRC' }
    expect(colones.transactions.map(pick)).toEqual([
      { ...account, date: '2026-02-01', amount: 10, direction: 'out', reference: '100000001', description: 'POR SALDO INFERIOR AL MINIMO (POR SALDO INFERIOR AL MINIMO)', kind: 'fee', feeConcept: 'min-balance' },
      { ...account, date: '2026-02-10', amount: 10150, direction: 'in', reference: '100000002', description: 'DR/CR LINEA SINPE (20260210000000000000000001 - pizza LUIS MORA SOLIS)', kind: 'transfer', detail: 'pizza', counterparty: { name: 'LUIS MORA SOLIS', organisation: false } },
      { ...account, date: '2026-02-10', amount: 10150, direction: 'out', reference: '100000003', description: 'PAGO TARJETA CRED (xxxx-xxxx-xxxx-1234)', kind: 'card-payment' },
      { ...account, date: '2026-02-15', amount: 2000, direction: 'in', reference: '100000004', description: 'DR/CR LINEA SINPE (20260215000000000000000002 - Alquiler febrero)', kind: 'transfer', detail: 'Alquiler febrero' },
      { ...account, date: '2026-02-20', amount: 2500, direction: 'out', reference: '100000005', description: 'DAVIVIENDA LINEA-TRF (TE 1 TE 1)', kind: 'transfer', detail: 'TE 1' },
    ])
    expect(colones.controls).toEqual([
      { accountId: 'bank:CR05000000000000000011', label: 'debits', currency: 'CRC', expected: 12660, actual: 12660 },
      { accountId: 'bank:CR05000000000000000011', label: 'credits', currency: 'CRC', expected: 12150, actual: 12150 },
      { accountId: 'bank:CR05000000000000000011', label: 'balance', currency: 'CRC', expected: 490, actual: 490 },
    ])
    expect(dollars.transactions).toEqual([])
    expect(failedControls(dollars)).toEqual([])
  })

  test('the second mail of a period merges into the first instead of doubling its rows', () => {
    const second = davivienda.parse(daviviendaStatement(1), 'maestra-dia-1.pdf')
    expect(second.map((statement) => statement.kind)).toEqual(['credit-card', 'bank-account'])
    const merged = mergeStatements([...statements, ...second])
    expect(merged.statements).toHaveLength(3)
    expect(merged.transactions).toHaveLength(card.transactions.length + colones.transactions.length)
  })

  test('claims no other bank’s statement', () => {
    for (const lines of [davibankCardStatement('DAVIbank (Costa Rica) S.A.'), cardNewGeneration, bankNewGeneration]) expect(davivienda.detect(lines)).toBe(false)
  })
})
