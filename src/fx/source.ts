import { isIsoDate, isRate } from './series.ts'
import type { DayRate } from './series.ts'

/**
 * Frankfurter republishes BCCR's daily reference rate (provider `bccr`), keyless and
 * with history back to 1983. Its single USD figure is BCCR's `venta` rate: it matched
 * the `venta` column of a second source on every day from 2020 to 2026.
 */
export const FX_SOURCE_URL = 'https://api.frankfurter.dev/v2/rates'
export const FX_SOURCE = `BCCR tipo de cambio de referencia, venta (colones por dólar), vía Frankfurter: ${FX_SOURCE_URL}?base=USD&quotes=CRC&providers=bccr`

export class FxSourceError extends Error {}

export function sourceUrl(from: string, to: string): string {
  const params = new URLSearchParams({ base: 'USD', quotes: 'CRC', providers: 'bccr', from, to })
  return `${FX_SOURCE_URL}?${params}`
}

/** `venta` rates the source published from `from` to `to`, inclusive. */
export async function fetchVenta(from: string, to: string, fetcher: typeof fetch = fetch): Promise<DayRate[]> {
  let response: Response
  try {
    response = await fetcher(sourceUrl(from, to), { headers: { accept: 'application/json' } })
  } catch (error) {
    throw new FxSourceError(`fx source unreachable: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (!response.ok) throw new FxSourceError(`fx source answered ${response.status}`)
  return parseSource(await response.json().catch(() => null))
}

export function parseSource(body: unknown): DayRate[] {
  if (!Array.isArray(body)) throw new FxSourceError('fx source answered something other than a list')
  return body.map((row: unknown) => {
    const entry = (typeof row === 'object' && row !== null ? row : {}) as Record<string, unknown>
    if (entry.base !== 'USD' || entry.quote !== 'CRC' || typeof entry.date !== 'string' || !isIsoDate(entry.date) || !isRate(entry.rate)) {
      throw new FxSourceError('fx source answered a malformed rate')
    }
    return { date: entry.date, rate: entry.rate }
  })
}
