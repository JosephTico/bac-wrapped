import { describe, expect, it } from 'vitest'
import type { Transaction } from '../domain/types'
import { buildDigest } from './digest'
import { CARD_A, purchase, refund, statementSet } from './testing'
import { buildWrapped } from './wrapped'

/** Two letters per index, `AA`, `AB` …: a name the normaliser keeps whole. */
const letters = (i: number) => String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26))

/** `n` invented shops, `Tienda Aa` …, the first spending the most; all in March. */
function shops(n: number): Transaction[] {
  return Array.from({ length: n }, (_, i) => buy(`2026-03-${String((i % 28) + 1).padStart(2, '0')}`, `TIENDA ${letters(i)}`, 100_000 - i * 500))
}

/** A purchase or refund as a BAC card prints it: the name, then the city after an underscore. */
const buy = (date: string, name: string, amount: number, extra: Partial<Transaction> = {}) => purchase(date, `${name}_ SAN`, amount, extra)
const back = (date: string, name: string, amount: number) => refund(date, `${name}_ SAN`, amount, { place: 'JOSE_ CRI' })

const build = (rows: Transaction[], rates?: Record<string, number>) => buildWrapped(statementSet([CARD_A], rows), rates ? { rates } : {})

describe('merchant ranking', () => {
  it('keeps every merchant by spend up to 100, starting with the top ten in their order', () => {
    const data = build(shops(120))
    const ranking = data.merchants!.ranking
    expect(ranking).toHaveLength(100)
    expect(data.totals.merchants).toBe(120)
    expect(ranking.slice(0, 10).map((m) => m.key)).toEqual(data.merchants!.bySpend.map((m) => m.key))
    expect(ranking.every((m, i) => i === 0 || ranking[i - 1].totalCrc >= m.totalCrc)).toBe(true)
    expect(ranking[0]).toEqual({ key: data.merchants!.bySpend[0].key, name: data.merchants!.bySpend[0].name, count: 1, totalCrc: 100_000 })
  })

  it('breaks ties as bySpend does: more purchases, then the key', () => {
    const data = build([
      buy('2026-03-01', 'TIENDA BETA', 5000),
      buy('2026-03-02', 'TIENDA ALFA', 5000),
      buy('2026-03-03', 'TIENDA GAMA', 2500),
      buy('2026-03-04', 'TIENDA GAMA', 2500),
    ])
    expect(data.merchants!.ranking.map((m) => m.key)).toEqual(['TIENDA GAMA', 'TIENDA ALFA', 'TIENDA BETA'])
    expect(data.merchants!.bySpend.map((m) => m.key)).toEqual(['TIENDA GAMA', 'TIENDA ALFA', 'TIENDA BETA'])
  })

  it('adds a merchant’s colones and dollars at each day’s rate, net of its refunds', () => {
    const data = build(
      [
        buy('2026-03-01', 'TIENDA DUAL', 10_000),
        buy('2026-03-02', 'TIENDA DUAL', 20, { currency: 'USD' }),
        back('2026-03-03', 'TIENDA DUAL', 2_000),
        buy('2026-03-04', 'TIENDA SOLA', 15_000),
      ],
      { '2026-03-02': 500 },
    )
    expect(data.merchants!.ranking.map((m) => [m.key, m.count, m.totalCrc])).toEqual([
      ['TIENDA DUAL', 2, 18_000],
      ['TIENDA SOLA', 1, 15_000],
    ])
  })
})

describe('category merchants', () => {
  const rows = [
    // Eleven supermarkets (rule-free names, so the trade word files them under groceries).
    ...Array.from({ length: 11 }, (_, i) => buy('2026-04-02', `SUPERMERCADO ${letters(i)}`, 20_000 - i * 1000)),
    buy('2026-04-03', 'SODA LA ESQUINA', 6_000),
    buy('2026-04-04', 'SODA LA ESQUINA', 6_000),
    buy('2026-04-05', 'TIENDA SIN RUBRO', 3_000),
  ]
  const data = build(rows)

  it('lists every merchant of a category, by spend, led by the top merchant', () => {
    const groceries = data.categories!.find((c) => c.id === 'groceries')!
    expect(groceries.merchants).toHaveLength(11)
    expect(groceries.merchants[0].name).toBe(groceries.topMerchant)
    expect(groceries.merchants.map((m) => m.totalCrc)).toEqual(Array.from({ length: 11 }, (_, i) => 20_000 - i * 1000))
  })

  it('stops at 100 in a category with more', () => {
    const many = build(Array.from({ length: 104 }, (_, i) => buy('2026-04-02', `SUPERMERCADO ${letters(i)}`, 200_000 - i * 1000)))
    const groceries = many.categories!.find((c) => c.id === 'groceries')!
    expect(groceries.merchants).toHaveLength(100)
    expect(groceries.merchants.at(-1)!.totalCrc).toBe(200_000 - 99 * 1000)
  })

  it('lists every merchant of a smaller category, the catch-all included', () => {
    const restaurants = data.categories!.find((c) => c.id === 'restaurants')!
    expect(restaurants.merchants).toEqual([{ key: 'SODA LA ESQUINA', name: restaurants.topMerchant, count: 2, totalCrc: 12_000 }])
    const other = data.categories!.find((c) => c.id === 'other')!
    expect(other.merchants.map((m) => m.key)).toEqual(['TIENDA SIN RUBRO'])
  })

  it('agrees with the merchant ranking on every line', () => {
    const byKey = new Map(data.merchants!.ranking.map((m) => [m.key, m]))
    for (const category of data.categories!) for (const merchant of category.merchants) expect(merchant).toEqual(byKey.get(merchant.key))
  })
})

describe('month purchases', () => {
  it('lists the month’s ten biggest purchases, dollars ordered at the day’s rate and kept in dollars', () => {
    const rows = [
      ...Array.from({ length: 12 }, (_, i) => buy(`2026-05-${String(i + 1).padStart(2, '0')}`, `TIENDA ${i}`, 1_000 * (i + 1))),
      buy('2026-05-20', 'TIENDA DOLAR', 30, { currency: 'USD' }),
      back('2026-05-21', 'TIENDA 11', 12_000),
      buy('2026-06-01', 'TIENDA JUNIO', 99_000),
    ]
    const may = build(rows, { '2026-05-20': 500 }).months!.list.find((m) => m.month === '2026-05')!
    expect(may.purchases).toHaveLength(10)
    expect(may.purchases[0]).toEqual({ date: '2026-05-20', name: 'Tienda Dolar', amount: { amount: 30, currency: 'USD' }, totalCrc: 15_000 })
    expect(may.purchases.slice(1).map((p) => p.totalCrc)).toEqual([12_000, 11_000, 10_000, 9_000, 8_000, 7_000, 6_000, 5_000, 4_000])
  })

  it('orders ties by date, then by name', () => {
    const rows = [buy('2026-05-03', 'TIENDA BETA', 5_000), buy('2026-05-03', 'TIENDA ALFA', 5_000), buy('2026-05-01', 'TIENDA GAMA', 5_000)]
    const may = build(rows).months!.list.find((m) => m.month === '2026-05')!
    expect(may.purchases.map((p) => p.name)).toEqual(['Tienda Gama', 'Tienda Alfa', 'Tienda Beta'])
  })
})

describe('the digest', () => {
  it('carries none of the rankings: at most the ten top merchants’ names', () => {
    const data = build(shops(60))
    const sent = JSON.stringify(buildDigest(data))
    const names = data.merchants!.ranking.map((m) => m.name)
    expect(names.slice(10).filter((name) => sent.includes(`"${name}"`))).toEqual([])
    expect(sent).not.toMatch(/"ranking"|"purchases":\[|"totalCrc"/)
  })
})
