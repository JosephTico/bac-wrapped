import { describe as suite, expect, it } from 'vitest'
import type { MerchantStat, WrappedData } from '../../insights/types'
import { claim } from '../big-night/copy'
import { blockLines, line as coverLine } from '../cover/copy'
import { lines as regularLines } from '../regular/copy'
import { factList } from '../top-merchants/copy'
import { clues, describe, details, HABIT_FROM } from './copy'

/** An invented merchant; each test changes how often it was bought from. */
function merchant(over: Partial<MerchantStat>): MerchantStat {
  return {
    key: 'soda la esquina',
    name: 'Soda La Esquina',
    category: 'restaurants',
    online: false,
    count: 12,
    total: { crc: 60_000, usd: 0, totalCrc: 60_000 },
    share: 0.2,
    first: '2026-03-02',
    last: '2026-03-28',
    biggest: { amount: 9_000, currency: 'CRC', date: '2026-03-14' },
    favouriteWeekday: 5,
    monthsActive: 1,
    ...over,
  }
}

/** Only what these lines read: the merchants and how many months the statements cover. */
function loaded(top: MerchantStat, months: number): WrappedData {
  return { year: 2026, firstName: null, coverage: { months }, categories: null, merchants: { bySpend: [top], byVisits: [top] } } as unknown as WrappedData
}

const weekday = /casi siempre/i

suite('a weekday is a habit only with enough purchases', () => {
  it('says nothing about the weekday of a merchant bought from once', () => {
    const once = merchant({ count: 1 })
    const data = loaded(once, 1)
    expect(clues(data, once)).toEqual(['1 compra'])
    expect(describe(data)).not.toMatch(weekday)
    expect(factList(once).join(' ')).not.toMatch(weekday)
  })

  it('keeps it out one purchase short of a habit and says it from there on', () => {
    const short = merchant({ count: HABIT_FROM - 1 })
    const enough = merchant({ count: HABIT_FROM })
    expect(clues(loaded(short, 1), short).join(' ')).not.toMatch(weekday)
    expect(clues(loaded(enough, 1), enough)).toContain('Casi siempre un sábado')
    expect(factList(enough)).toContain('Casi siempre un sábado')
    expect(describe(loaded(enough, 1))).toMatch(/Casi siempre un sábado\.$/)
  })
})

suite('one month of statements', () => {
  it('does not count the months a merchant was active out of one', () => {
    const top = merchant({})
    expect(details(loaded(top, 1), top).map(([label]) => label)).toEqual(['Tu compra más grande'])
    const months = merchant({ monthsActive: 4 })
    expect(details(loaded(months, 6), months).at(-1)).toEqual(['Compraste ahí en', '4 de 6 meses'])
  })

  it('leaves the regular with its claim alone when there is neither a habit nor months to count', () => {
    const few = merchant({ count: 3 })
    expect(regularLines(loaded(few, 1), few)).toEqual(['Es el lugar al que más fuiste.'])
    expect(regularLines(loaded(few, 6), merchant({ count: 3, monthsActive: 2 }))).toEqual(['Es el lugar al que más fuiste.', 'En 2 de 6 meses.'])
    expect(regularLines(loaded(merchant({}), 6), merchant({ monthsActive: 5 }))).toEqual(['Es el lugar al que más fuiste.', 'Casi siempre un sábado, en 5 de 6 meses.'])
  })

  it('is called a month, and a year only from ten months up', () => {
    const top = merchant({})
    expect(blockLines(loaded(top, 1))[0]).toBe('TU MES')
    expect(blockLines(loaded(top, 4))[0]).toBe('TUS 4 MESES')
    expect(blockLines(loaded(top, 11))[0]).toBe('TU AÑO')
    expect(claim(1)).toEqual(['TU SALIDA', 'MÁS CARA', 'DEL MES'])
    expect(claim(4)).toEqual(['TU SALIDA', 'MÁS CARA'])
    expect(claim(12)).toEqual(['TU SALIDA', 'MÁS CARA', 'DEL AÑO'])
  })

  it('says so in the cover line, with or without a name', () => {
    const top = merchant({})
    expect(coverLine(loaded(top, 1))).toBe('Este es tu mes.')
    expect(coverLine(loaded(top, 4))).toBe('Estos son tus 4 meses.')
    expect(coverLine(loaded(top, 11))).toBe('Este es tu año.')
    expect(coverLine({ ...loaded(top, 11), firstName: 'Valeria' })).toBe('Valeria, este es tu año.')
    expect(coverLine({ ...loaded(top, 4), firstName: 'Valeria' })).toBe('Valeria, estos son tus 4 meses.')
  })
})
