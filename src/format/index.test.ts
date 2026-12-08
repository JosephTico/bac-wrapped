import { afterEach, describe, expect, it, vi } from 'vitest'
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
  formatDecimal,
  joinNumberParts,
  plural,
  pluralNoun,
} from '.'

const NBSP = '\u00a0'
/** Writes the expected no-break spaces as `·` so expectations stay readable. */
const nb = (text: string) => text.replace(/·/g, NBSP)

type Parts = Intl.NumberFormatPart[]
const part = (type: Intl.NumberFormatPartTypes, value: string) => ({ type, value })

/** How WebKit's ICU prints es-CR: dot groups, comma decimals, U+202F before `%`. */
const webkit = {
  count: [part('integer', '1'), part('group', '.'), part('integer', '191')],
  colones: [part('currency', '₡'), part('integer', '1'), part('group', '.'), part('integer', '250'), part('group', '.'), part('integer', '000')],
  dollars: [part('minusSign', '−'), part('currency', '$'), part('integer', '1'), part('group', '.'), part('integer', '234'), part('decimal', ','), part('fraction', '56')],
  decimal: [part('integer', '2'), part('decimal', ','), part('fraction', '9')],
  percent: [part('integer', '23'), part('literal', '\u202f'), part('percentSign', '%')],
} satisfies Record<string, Parts>

/** How Chromium and Node print it: space groups, comma decimals, no space before `%`. */
const chromium = {
  count: [part('integer', '1'), part('group', NBSP), part('integer', '191')],
  colones: [part('currency', '₡'), part('integer', '1'), part('group', NBSP), part('integer', '250'), part('group', NBSP), part('integer', '000')],
  dollars: [part('minusSign', '-'), part('currency', '$'), part('integer', '1'), part('group', NBSP), part('integer', '234'), part('decimal', ','), part('fraction', '56')],
  decimal: [part('integer', '2'), part('decimal', ','), part('fraction', '9')],
  percent: [part('integer', '23'), part('percentSign', '%')],
} satisfies Record<string, Parts>

describe('joinNumberParts', () => {
  it.each([
    ['count', '1·191'],
    ['colones', '₡1·250·000'],
    ['dollars', '-$1·234,56'],
    ['decimal', '2,9'],
    ['percent', '23%'],
  ] as const)('writes %s the same for WebKit and Chromium parts', (kind, expected) => {
    expect(joinNumberParts(webkit[kind])).toBe(nb(expected))
    expect(joinNumberParts(chromium[kind])).toBe(nb(expected))
  })

  it('maps a dot decimal and a narrow no-break space group too', () => {
    expect(joinNumberParts([part('integer', '1'), part('group', '\u202f'), part('integer', '234'), part('decimal', '.'), part('fraction', '5')])).toBe(nb('1·234,5'))
  })
})

describe('formatters whatever the engine returns', () => {
  afterEach(() => vi.restoreAllMocks())

  it.each([
    ['WebKit', webkit],
    ['Chromium', chromium],
  ] as const)('give one output for %s-style parts', (_engine, style) => {
    // Every formatter goes through `formatToParts`; stub it per call with the engine's parts.
    const queue: Parts[] = [style.count, style.colones, style.colones, style.dollars, style.decimal, style.percent]
    vi.spyOn(Intl.NumberFormat.prototype, 'formatToParts').mockImplementation(() => queue.shift()!)
    expect(formatCount(1191)).toBe(nb('1·191'))
    expect(formatColones(1250000)).toBe(nb('₡1·250·000'))
    expect(formatMoney(1250000, 'CRC')).toBe(nb('₡1·250·000'))
    expect(formatMoney(-1234.56, 'USD')).toBe(nb('-$1·234,56'))
    expect(formatCompactColones(2_940_000)).toBe(nb('₡2,9·M'))
    expect(formatPercent(0.23)).toBe('23%')
    expect(queue).toHaveLength(0)
  })
})

describe('es-CR formatters on this engine', () => {
  it('formats colones without decimals and dollars with two', () => {
    expect(formatMoney(1250000, 'CRC')).toBe(nb('₡1·250·000'))
    expect(formatMoney(1234.5, 'USD')).toBe(nb('$1·234,50'))
    expect(formatMoneyValue({ amount: 999.4, currency: 'CRC' })).toBe('₡999')
    expect(formatColones(25300.6)).toBe(nb('₡25·301'))
  })

  it('uses only no-break spaces and commas as separators', () => {
    for (const text of [formatCount(1191), formatCompactColones(1250000), formatPercent(0.234), formatMoney(98765.43, 'USD')]) {
      expect(text).not.toMatch(/[ .\u202f]/)
    }
    expect(formatPercent(0.234)).toBe('23%')
    expect(formatCount(12345)).toBe(nb('12·345'))
  })

  it('compacts colones to millions, thousands or the plain amount', () => {
    expect(formatCompactColones(2_940_000)).toBe(nb('₡2,9·M'))
    expect(formatCompactColones(3_000_000)).toBe(nb('₡3·M'))
    expect(formatCompactColones(1_250_000_000)).toBe(nb('₡1·250·M'))
    expect(formatCompactColones(999_600)).toBe(nb('₡1·M'))
    expect(formatCompactColones(870_400)).toBe(nb('₡870·mil'))
    expect(formatCompactColones(1_000)).toBe(nb('₡1·mil'))
    expect(formatCompactColones(999.4)).toBe('₡999')
    expect(formatCompactColones(-25_300)).toBe(nb('-₡25·mil'))
  })

  it('formats dates, months and weekdays in Spanish', () => {
    expect(formatLongDate('2026-11-14')).toBe('14 de noviembre')
    expect(formatLongDate('2026-01-01')).toBe('1 de enero')
    expect(formatMonthName('2026-03')).toBe('marzo')
    expect(formatMonthName(12)).toBe('diciembre')
    expect(formatWeekday(0)).toBe('lunes')
    expect(formatWeekday(6)).toBe('domingo')
  })
})

describe('plural', () => {
  it('formats the count and picks the noun that agrees with it', () => {
    expect(plural(1, 'compra', 'compras')).toBe('1 compra')
    expect(plural(0, 'compra', 'compras')).toBe('0 compras')
    expect(plural(2, 'vez', 'veces')).toBe('2 veces')
    expect(plural(1308, 'compra', 'compras')).toBe(nb('1·308 compras'))
  })

  it('returns only the noun for a heading set apart from its figure', () => {
    expect(pluralNoun(1, 'compra', 'compras')).toBe('compra')
    expect(pluralNoun(1308, 'compra', 'compras')).toBe('compras')
  })

  it('formats a decimal with a comma', () => {
    expect(formatDecimal(2.94)).toBe('2,9')
    expect(formatDecimal(21)).toBe('21')
  })
})
