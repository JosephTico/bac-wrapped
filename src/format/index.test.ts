import { describe, expect, it } from 'vitest'
import {
  formatColones,
  formatCompactColones,
  formatCount,
  formatLongDate,
  formatMoney,
  formatMoneyValue,
  formatMonthName,
  formatPercent,
  formatWeekday,
} from '.'

/** es-CR groups with non-breaking spaces; compare with plain ones. */
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ')

describe('es-CR formatters', () => {
  it('formats colones without decimals and dollars with two', () => {
    expect(plain(formatMoney(1250000, 'CRC'))).toBe('₡1 250 000')
    expect(plain(formatMoney(1234.5, 'USD'))).toBe('$1 234,50')
    expect(plain(formatMoneyValue({ amount: 999.4, currency: 'CRC' }))).toBe('₡999')
    expect(plain(formatColones(25300.6))).toBe('₡25 301')
  })

  it('compacts large colones amounts', () => {
    const compact = plain(formatCompactColones(1250000))
    expect(compact).toMatch(/^₡1,3/)
    expect(compact).not.toContain('250')
  })

  it('formats dates, months and weekdays in Spanish', () => {
    expect(formatLongDate('2026-11-14')).toBe('14 de noviembre')
    expect(formatLongDate('2026-01-01')).toBe('1 de enero')
    expect(formatMonthName('2026-03')).toBe('marzo')
    expect(formatMonthName(12)).toBe('diciembre')
    expect(formatWeekday(0)).toBe('lunes')
    expect(formatWeekday(6)).toBe('domingo')
  })

  it('formats percents and counts', () => {
    expect(plain(formatPercent(0.234))).toMatch(/^23\s?%$/)
    expect(plain(formatCount(12345))).toBe('12 345')
  })
})
