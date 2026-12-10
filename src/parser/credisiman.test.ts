import { describe, expect, test } from 'vitest'
import type { Transaction } from '../domain/types'
import { credisimanCard } from './credisiman'
import { credisimanCardStatement } from './credisiman.fixtures'
import { failedControls } from './index'

const pick = ({ id: _id, ...rest }: Transaction) => rest

describe('Credisiman card statements', () => {
  const [statement] = credisimanCard.parse(credisimanCardStatement, 'credisiman.pdf')

  test('reads the account, the cut date, the period and the holder', () => {
    expect(statement).toMatchObject({ bank: 'credisiman', kind: 'credit-card', statementDate: '2027-03-15', periodStart: '2027-02-16', holderName: 'MORA SOLIS ANA' })
    expect(statement.accounts).toEqual([
      { id: 'cc:credisiman:4321', kind: 'credit-card', label: 'VISA ···4321', brand: 'VISA', principalCard: '4321', loyaltyPlan: 'DEMOPREMIA' },
    ])
  })

  test('classifies credits, purchases, interest and charges, with each card and its holder', () => {
    const card = { accountId: 'cc:credisiman:4321' }
    const ana = { ...card, card: '4321', cardholder: 'MORA SOLIS ANA' }
    const luis = { ...card, card: '8765', cardholder: 'MORA SOLIS LUIS' }
    const cut = { ...card, date: '2027-03-15', kind: 'interest' as const }
    expect(statement.transactions.map(pick)).toEqual([
      { ...ana, date: '2027-03-01', description: 'Gracias por su Pago', currency: 'CRC', amount: 91500, direction: 'in', kind: 'card-payment' },
      { ...ana, date: '2027-03-03', description: 'Gracias por su Pago', currency: 'USD', amount: 20, direction: 'in', kind: 'card-payment' },
      { ...ana, date: '2027-03-05', description: 'REVERSION FARMACIA DEMO SAN JOSE', place: 'CR', currency: 'CRC', amount: 5000, direction: 'in', kind: 'refund' },
      { ...ana, date: '2027-02-20', description: 'SUPERMERCADO DEMO ESCAZU', place: 'CR', currency: 'CRC', amount: 25000, direction: 'out', kind: 'purchase' },
      { ...ana, date: '2027-02-22', description: 'STREAMDEMO.COM P123456789 Dublin', currency: 'USD', amount: 40, direction: 'out', kind: 'purchase' },
      { ...ana, date: '2027-02-22', description: 'IVA', currency: 'USD', amount: 5.2, direction: 'out', kind: 'tax' },
      { ...luis, date: '2027-02-25', description: 'RESTAURANTE DEMO HEREDIA', place: 'CR', currency: 'CRC', amount: 12000, direction: 'out', kind: 'purchase' },
      { ...luis, date: '2027-02-28', description: 'BONIFICACION PREMIA', currency: 'CRC', amount: 3000, direction: 'in', kind: 'points-redemption' },
      { ...cut, description: 'Monto de intereses corrientes', currency: 'CRC', amount: 2500, direction: 'out', interestConcept: 'charged' },
      { ...cut, description: 'Monto de intereses corrientes del período actual', currency: 'CRC', amount: 1200, direction: 'out', interestConcept: 'provisional' },
      { ...cut, description: 'Monto de intereses corrientes del período actual', currency: 'USD', amount: 1.5, direction: 'out', interestConcept: 'provisional' },
      { ...cut, description: 'Reversión de intereses corrientes del período anterior', currency: 'CRC', amount: 1000, direction: 'in', interestConcept: 'provisional-reversal' },
      { ...cut, description: 'Monto por intereses moratorios', currency: 'CRC', amount: 300, direction: 'out', interestConcept: 'late' },
      { ...card, date: '2027-03-10', description: 'COMISION RETIRO CAJERO SAN JOSE', place: 'CR', currency: 'CRC', amount: 2000, direction: 'out', kind: 'fee', feeConcept: 'atm' },
      { ...card, date: '2027-03-12', description: 'SEGURO DE PROTECCION DEMO', currency: 'USD', amount: 3, direction: 'out', kind: 'other' },
    ])
  })

  test('reconciles purchases, credits, interest and charges per currency', () => {
    expect(statement.controls.map(({ label, currency }) => `${label} ${currency}`)).toEqual([
      'purchases CRC', 'purchases USD', 'payments CRC', 'payments USD', 'interest CRC', 'interest USD', 'charges CRC', 'charges USD',
    ])
    expect(failedControls(statement)).toEqual([])
  })

  test('a row the parser misses fails its control', () => {
    const lines = credisimanCardStatement.filter((line) => !line.text.includes('RESTAURANTE DEMO'))
    const [missing] = credisimanCard.parse(lines, 'credisiman.pdf')
    expect(failedControls(missing).map(({ label, currency, expected, actual }) => ({ label, currency, expected, actual }))).toEqual([
      { label: 'purchases', currency: 'CRC', expected: 34000, actual: 22000 },
    ])
  })

  test('a lost interest concept fails the interest control', () => {
    const lines = credisimanCardStatement.filter((line) => line.text !== 'Monto por intereses moratorios')
    expect(failedControls(credisimanCard.parse(lines, 'credisiman.pdf')[0]).map(({ label, currency }) => `${label} ${currency}`)).toEqual(['interest CRC'])
  })

  test('reads the points box', () => {
    expect(statement.loyalty).toEqual([{ accountId: 'cc:credisiman:4321', plan: 'DEMOPREMIA', balance: 1150, lateDeduction: 0 }])
  })
})
