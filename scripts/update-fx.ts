/**
 * Refreshes `public/fx/<year>.json` from the BCCR series: writes any missing year from
 * 2015 on, and re-downloads every year whose file stops before its last day (the current
 * year, or last year right after New Year). A file is rewritten only when its rates change.
 *
 *   pnpm fx:update
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { addDays, buildYearFile, costaRicaToday, FIRST_FX_YEAR, lastDay, parseYearFile } from '../src/fx/series.ts'
import type { FxYearFile } from '../src/fx/series.ts'
import { FX_SOURCE, fetchVenta } from '../src/fx/source.ts'

const DIR = join(import.meta.dirname, '..', 'public', 'fx')
/** Days fetched before 1 January, so the year starts with the previous rate if the source skipped it. */
const CARRY_DAYS = 10

const today = costaRicaToday()
const currentYear = Number(today.slice(0, 4))
await mkdir(DIR, { recursive: true })

for (let year = FIRST_FX_YEAR; year <= currentYear; year++) {
  const path = join(DIR, `${year}.json`)
  const existing = await readYear(path)
  const end = year === currentYear ? today : `${year}-12-31`
  if (existing && lastDay(existing) >= end) continue

  const points = await fetchVenta(addDays(`${year}-01-01`, -CARRY_DAYS), end)
  const next = buildYearFile(year, points, FX_SOURCE, today)
  if (!next) throw new Error(`${year}: the source has no rates`)
  if (existing && sameRates(existing, next)) {
    console.log(`${year}: unchanged, source still ends ${lastDay(existing)}`)
    continue
  }
  await writeFile(path, `${JSON.stringify(next)}\n`)
  console.log(`${year}: ${next.venta.length} days, ${next.start} to ${lastDay(next)}`)
}

async function readYear(path: string): Promise<FxYearFile | null> {
  try {
    return parseYearFile(JSON.parse(await readFile(path, 'utf8')))
  } catch {
    return null
  }
}

function sameRates(a: FxYearFile, b: FxYearFile): boolean {
  return a.start === b.start && a.venta.length === b.venta.length && a.venta.every((rate, index) => rate === b.venta[index])
}
