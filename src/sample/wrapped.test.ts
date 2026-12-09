import { describe, expect, it } from 'vitest'
import { sampleWrapped } from './wrapped'

describe('sample narrative', () => {
  const narrative = sampleWrapped.narrative!

  it('says plata, with harina at most once', () => {
    expect(JSON.stringify(narrative).match(/harina/gi)?.length ?? 0).toBeLessThanOrEqual(1)
  })
})

describe('sample salary', () => {
  it('has payday spend whose ratio is the payday multiplier', () => {
    const { paydaySpend, paydayMultiplier } = sampleWrapped.salary!
    expect(paydaySpend!.paydayCrc / paydaySpend!.otherCrc).toBeCloseTo(paydayMultiplier!, 2)
  })
})

describe('sample rankings', () => {
  const { merchants, categories, months, totals } = sampleWrapped

  it('ranks merchants by spend, the top ten first, within the year’s merchants', () => {
    const ranking = merchants!.ranking
    expect(ranking.slice(0, 10).map((m) => m.key)).toEqual(merchants!.bySpend.map((m) => m.key))
    expect(ranking.every((m, i) => i === 0 || ranking[i - 1].totalCrc > m.totalCrc)).toBe(true)
    expect(new Set(ranking.map((m) => m.key)).size).toBe(ranking.length)
    expect(ranking.length).toBe(Math.min(100, totals.merchants))
    expect(ranking.reduce((sum, m) => sum + m.totalCrc, 0)).toBeLessThan(totals.spent.totalCrc)
    expect(ranking.some((m) => m.name.length >= 30)).toBe(true)
  })

  it('lists each category’s merchants within its total and count, led by its top merchant', () => {
    for (const category of categories!) {
      const list = category.merchants
      expect(list[0].name).toBe(category.topMerchant)
      expect(list.length).toBeLessThanOrEqual(10)
      expect(list.reduce((sum, m) => sum + m.totalCrc, 0)).toBeLessThanOrEqual(category.total.totalCrc + 1)
      expect(list.reduce((sum, m) => sum + m.count, 0)).toBeLessThanOrEqual(category.count)
    }
  })

  it('gives every month ten purchases, biggest first, within its total', () => {
    for (const month of months!.list) {
      expect(month.purchases).toHaveLength(10)
      expect(month.purchases.every((p, i) => i === 0 || month.purchases[i - 1].totalCrc >= p.totalCrc)).toBe(true)
      expect(month.purchases.every((p) => p.date.startsWith(month.month))).toBe(true)
      expect(month.purchases.reduce((sum, p) => sum + p.totalCrc, 0)).toBeLessThanOrEqual(month.spent.totalCrc)
    }
    const all = months!.list.flatMap((m) => m.purchases)
    expect(all.some((p) => p.amount.currency === 'USD')).toBe(true)
    expect(all.some((p) => p.name.length >= 30)).toBe(true)
  })
})
