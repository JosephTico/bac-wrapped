import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { addDays, buildYearFile, expandYearFile, fillDays, FIRST_FX_YEAR, lastDay, parseYearFile } from './series.ts'

describe('year files', () => {
  it('round-trips through JSON, carrying the previous rate into skipped days and 1 January', () => {
    const points = [
      { date: '2023-12-29', rate: 540.5 },
      { date: '2024-01-03', rate: 526.88 },
      { date: '2024-01-06', rate: 527.1 },
    ]
    const file = buildYearFile(2024, points, 'test source', '2024-01-07')
    const parsed = parseYearFile(JSON.parse(JSON.stringify(file)))

    expect(parsed).toEqual(file)
    expect(parsed && expandYearFile(parsed)).toEqual({
      '2024-01-01': 540.5,
      '2024-01-02': 540.5,
      '2024-01-03': 526.88,
      '2024-01-04': 526.88,
      '2024-01-05': 526.88,
      '2024-01-06': 527.1,
    })
    expect(parsed && lastDay(parsed)).toBe('2024-01-06')
  })

  it('ends at the last day the source has and never runs past the year', () => {
    const days = fillDays([{ date: '2024-12-30', rate: 512 }, { date: '2025-01-02', rate: 513 }], '2024-12-30', '2024-12-31')
    expect(days).toEqual({ '2024-12-30': 512, '2024-12-31': 512 })
  })

  it('rejects files that are malformed or spill into another year', () => {
    const good = { year: 2024, start: '2024-12-30', source: 's', downloaded: '2025-01-01', venta: [512, 512] }
    expect(parseYearFile(good)).toEqual(good)
    expect(parseYearFile({ ...good, venta: [512, 512, 513] })).toBeNull()
    expect(parseYearFile({ ...good, venta: [512, 'x'] })).toBeNull()
    expect(parseYearFile({ ...good, start: '2023-12-30' })).toBeNull()
    expect(parseYearFile({ ...good, venta: [] })).toBeNull()
    expect(parseYearFile(null)).toBeNull()
  })

  it('ships one valid file per year from 2015, each continuing the previous one', () => {
    const dir = join(import.meta.dirname, '..', '..', 'public', 'fx')
    const names = readdirSync(dir).filter((name) => name.endsWith('.json')).sort()
    const files = names.map((name) => parseYearFile(JSON.parse(readFileSync(join(dir, name), 'utf8'))))
    expect(files.map((file) => file?.year)).toEqual(names.map((_, index) => FIRST_FX_YEAR + index))
    files.forEach((file, index) => {
      expect(file?.start).toBe(`${FIRST_FX_YEAR + index}-01-01`)
      if (index > 0) expect(addDays(lastDay(files[index - 1]!), 1)).toBe(file?.start)
    })
  })
})
