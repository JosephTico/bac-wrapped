import { describe, expect, test } from 'vitest'
import type { Transaction } from '../domain/types'
import { davibankCard } from './davibank'
import { davibankCardStatement, davibankEmptyStatement } from './davibank.fixtures'
import { daviviendaStatement } from './davivienda.fixtures'
import { bankNewGeneration, cardNewGeneration } from './fixtures'

const pick = ({ id: _id, ...rest }: Transaction) => rest

describe('Davibank card statements', () => {
  const [statement] = davibankCard.parse(davibankCardStatement('DAVIbank (Costa Rica) S.A.'), 'davibank.pdf')

  test('reads the card account and the cut date', () => {
    expect(statement).toMatchObject({ bank: 'davibank', kind: 'credit-card', statementDate: '2026-03-09', periodStart: '2026-02-09', holderName: 'ANA' })
    expect(statement.accounts).toEqual([{ id: 'cc:davibank:4321', kind: 'credit-card', label: 'VISA ···4321', principalCard: '4321', brand: 'VISA' }])
  })

  test('classifies payments, purchases, interest and charges, ignoring the margin strip', () => {
    const card = { accountId: 'cc:davibank:4321' }
    const ana = { ...card, card: '4321', cardholder: 'ANA MORA S' }
    expect(statement.transactions.map(pick)).toEqual([
      { ...ana, date: '2026-02-15', description: 'SINPE - Pago (-1,500.00)', currency: 'CRC', amount: 1500, direction: 'in', kind: 'card-payment' },
      { ...ana, date: '2026-02-20', description: 'PAGO EN LINEA', currency: 'USD', amount: 10, direction: 'in', kind: 'card-payment' },
      { ...ana, date: '2026-02-20', description: 'CAFE INVENTADO', place: 'SAN JOSE / CR', currency: 'CRC', amount: 2500, direction: 'out', kind: 'purchase' },
      { ...ana, date: '2026-02-25', description: 'TIENDA FICTICIA', place: 'MIAMI / US', currency: 'USD', amount: 25.1, direction: 'out', kind: 'purchase' },
      { ...ana, date: '2026-02-26', description: 'TIENDA FICTICIA', place: 'MIAMI / US', currency: 'USD', amount: 5.1, direction: 'in', kind: 'refund' },
      { ...card, card: '8765', cardholder: 'LUIS MORA S', date: '2026-02-27', description: 'SUPER DE PRUEBA', place: 'HEREDIA / CR', currency: 'CRC', amount: 1000, direction: 'out', kind: 'purchase' },
      { ...card, date: '2026-03-09', description: 'Monto por intereses corrientes del periodo actual', currency: 'CRC', amount: 120.5, direction: 'out', kind: 'interest', interestConcept: 'provisional' },
      { ...card, date: '2026-03-09', description: 'Reversión por intereses corrientes del periodo anterior', currency: 'CRC', amount: 80, direction: 'in', kind: 'interest', interestConcept: 'provisional-reversal' },
      { ...card, card: undefined, date: '2026-02-28', description: 'CARGO POR REPOSICION', place: 'SAN JOSE / CR', currency: 'CRC', amount: 3000, direction: 'out', kind: 'fee', feeConcept: 'other' },
    ])
  })

  test('reconciles purchases and payments per currency against the printed totals', () => {
    expect(statement.controls).toEqual([
      { accountId: 'cc:davibank:4321', label: 'purchases', currency: 'CRC', expected: 3500, actual: 3500 },
      { accountId: 'cc:davibank:4321', label: 'purchases', currency: 'USD', expected: 20, actual: 20 },
      { accountId: 'cc:davibank:4321', label: 'payments', currency: 'CRC', expected: 1500, actual: 1500 },
      { accountId: 'cc:davibank:4321', label: 'payments', currency: 'USD', expected: 10, actual: 10 },
    ])
  })

  test('reads the Scotiabank-branded statements the bank sent before its rebrand', () => {
    const lines = davibankCardStatement('Scotiabank de Costa Rica S.A.')
    expect(davibankCard.detect(lines)).toBe(true)
    const [scotia] = davibankCard.parse(lines, 'scotiabank.pdf')
    expect(scotia.accounts).toEqual(statement.accounts)
    expect(scotia.transactions).toEqual(statement.transactions)
  })

  test('a month without movements still reconciles, at zero', () => {
    const [empty] = davibankCard.parse(davibankEmptyStatement(), 'vacio.pdf')
    expect(empty.transactions).toEqual([])
    expect(empty.controls.map((control) => [control.label, control.currency, control.expected, control.actual])).toEqual([
      ['purchases', 'CRC', 0, 0],
      ['purchases', 'USD', 0, 0],
      ['payments', 'CRC', 0, 0],
      ['payments', 'USD', 0, 0],
    ])
  })

  test('claims no other bank’s statement', () => {
    for (const lines of [daviviendaStatement(3), cardNewGeneration, bankNewGeneration]) expect(davibankCard.detect(lines)).toBe(false)
  })
})
