import { describe, expect, it } from 'vitest'
import type { Transaction } from '../domain/types'
import { estimateFromNet, type MonthlyDeductions } from '../payroll'
import { buildDeductions, classifyIncome } from './bank'
import { bankRow } from './testing'

const NAMES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre']

/** The two quincenas of `year-month`, each paying `net`. */
function quincenas(year: number, month: number, net: number): Transaction[] {
  const mm = String(month).padStart(2, '0')
  return [
    bankRow(`${year}-${mm}-15`, net, { id: `${year}-${mm}-I`, kind: 'payroll', direction: 'in', description: `I Quincena ${NAMES[month - 1]}` }),
    bankRow(`${year}-${mm}-28`, net, { id: `${year}-${mm}-II`, kind: 'payroll', direction: 'in', description: `II Quincena ${NAMES[month - 1]}` }),
  ]
}

const months = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)
const deductions = (rows: Transaction[]) => buildDeductions(classifyIncome(rows), (tx) => tx.amount)!

/** Months estimated one by one with the real tables, summed. */
function summed(list: { net: number; year: number; part?: number }[]) {
  const total = { grossCrc: 0, cajaCrc: 0, rentaCrc: 0, employerCrc: 0 }
  for (const { net, year, part = 1 } of list) {
    const month = estimateFromNet(net, year) as MonthlyDeductions
    for (const key of Object.keys(total) as (keyof typeof total)[]) total[key] += month[key] * part
  }
  return total
}

describe('buildDeductions with the real tables', () => {
  it('gives a flat year the result of one average month', () => {
    const result = deductions(months(1, 12).flatMap((m) => quincenas(2026, m, 700_000)))
    const month = estimateFromNet(1_400_000, 2026)!
    expect(result).toMatchObject({ months: 12, grossCrc: month.grossCrc * 12, cajaCrc: month.cajaCrc * 12, rentaCrc: month.rentaCrc * 12 })
    expect(result.share).toBeCloseTo((month.cajaCrc + month.rentaCrc) / month.grossCrc, 10)
  })

  it('taxes a raise in July on the months that carry it, more than an average month would', () => {
    const rows = [...months(1, 6).flatMap((m) => quincenas(2026, m, 450_000)), ...months(7, 12).flatMap((m) => quincenas(2026, m, 1_100_000))]
    const result = deductions(rows)
    const expected = summed([...months(1, 6).map(() => ({ net: 900_000, year: 2026 })), ...months(7, 12).map(() => ({ net: 2_200_000, year: 2026 }))])
    expect(result.rentaCrc).toBeCloseTo(expected.rentaCrc, 2)
    const mean = estimateFromNet((6 * 900_000 + 6 * 2_200_000) / 12, 2026)!
    expect(result.rentaCrc).toBeGreaterThan(mean.rentaCrc * 12)
  })

  it('uses each year’s table for the months earned in it', () => {
    const rows = [...quincenas(2025, 12, 900_000), ...months(1, 12).flatMap((m) => quincenas(2026, m, 900_000))]
    const result = deductions(rows)
    const expected = summed([{ net: 1_800_000, year: 2025 }, ...months(1, 12).map(() => ({ net: 1_800_000, year: 2026 }))])
    expect(result.months).toBe(13)
    expect(result.grossCrc).toBeCloseTo(expected.grossCrc, 2)
    expect(result.cajaCrc).toBeCloseTo(expected.cajaCrc, 2)
    expect(result.rentaCrc).toBeCloseTo(expected.rentaCrc, 2)
    // Same net, different brackets and Caja rate: the two years' months differ.
    expect(estimateFromNet(1_800_000, 2025)!.grossCrc).not.toBe(estimateFromNet(1_800_000, 2026)!.grossCrc)
  })

  it('gives December’s pay paid on 2 January December’s table', () => {
    const [first, second] = quincenas(2025, 12, 900_000)
    const late = { ...second, date: '2026-01-02' }
    const result = deductions([first, late])
    expect(result.months).toBe(1)
    expect(result.grossCrc).toBe(estimateFromNet(1_800_000, 2025)!.grossCrc)
  })

  it('counts a month with one of its two paydays as half a month at the full month’s rate', () => {
    const rows = [quincenas(2026, 1, 800_000)[1], ...months(2, 3).flatMap((m) => quincenas(2026, m, 800_000))]
    const result = deductions(rows)
    const month = estimateFromNet(1_600_000, 2026)!
    expect(result.months).toBe(2.5)
    expect(result.rentaCrc).toBeCloseTo(month.rentaCrc * 2.5, 2)
  })

  it('takes monthly pay as one month per payday', () => {
    const rows = months(1, 4).map((m) => bankRow(`2026-0${m}-28`, 1_500_000, { id: `m${m}`, kind: 'payroll', direction: 'in', description: 'Salario' }))
    const result = deductions(rows)
    expect(result.months).toBe(4)
    expect(result.rentaCrc).toBeCloseTo(estimateFromNet(1_500_000, 2026)!.rentaCrc * 4, 2)
  })

  it('takes an extra payment within a month as part of that month', () => {
    const rows = [...months(1, 3).flatMap((m) => quincenas(2026, m, 700_000)), bankRow('2026-02-20', 300_000, { id: 'extra', kind: 'payroll', direction: 'in', description: 'Comisiones Febrero' })]
    const result = deductions(rows)
    expect(result.months).toBe(3)
    const expected = summed([{ net: 1_400_000, year: 2026 }, { net: 1_700_000, year: 2026 }, { net: 1_400_000, year: 2026 }])
    expect(result.rentaCrc).toBeCloseTo(expected.rentaCrc, 2)
  })

  it('leaves the aguinaldo and the salario escolar out: both are exempt', () => {
    const year = months(1, 12).flatMap((m) => quincenas(2026, m, 700_000))
    const exempt = [
      bankRow('2026-12-18', 1_400_000, { id: 'ag', kind: 'payroll', direction: 'in', description: 'Pago Aguinaldo 2026' }),
      bankRow('2026-01-20', 900_000, { id: 'se', kind: 'payroll', direction: 'in', description: 'Salario Escolar 2026' }),
    ]
    expect(deductions([...year, ...exempt])).toEqual(deductions(year))
  })

  it('withholds no renta under the exempt bracket, and still the Caja', () => {
    const result = deductions(months(1, 6).flatMap((m) => quincenas(2026, m, 300_000)))
    expect(result.rentaCrc).toBe(0)
    expect(result.cajaCrc).toBeGreaterThan(0)
    expect(result.share).toBeCloseTo(0.1083, 4)
  })
})
