import { addDays, costaRicaToday, expandYearFile, FX_API_MAX_DAYS, isRate, lastDay, parseYearFile } from './series.ts'

/**
 * `venta` rates for every day from `from` to `to` that has one: the bundled
 * `/fx/<year>.json` files first, then `/api/fx` for the days after the last bundled
 * entry. Never throws; a missing year or a failed API call just leaves days out.
 *
 * With `api: false` only the static files are requested, so the dates of the
 * statements stay on the device; `rateOn` then gives the days after the last
 * bundled one that day's rate.
 */
export async function loadRates(from: string, to: string, { api = true }: { api?: boolean } = {}): Promise<Record<string, number>> {
  const firstYear = Number(from.slice(0, 4))
  const lastYear = Number(to.slice(0, 4))
  const years: number[] = []
  for (let year = firstYear; year <= lastYear; year++) years.push(year)
  const files = await Promise.all(years.map(loadYear))

  const rates: Record<string, number> = {}
  let bundledUntil: string | null = null
  for (const file of files) {
    if (!file) continue
    for (const [date, rate] of Object.entries(expandYearFile(file))) {
      if (date >= from && date <= to) rates[date] = rate
    }
    const last = lastDay(file)
    if (bundledUntil === null || last > bundledUntil) bundledUntil = last
  }

  if (!api) return rates
  const today = costaRicaToday()
  const tailFrom = bundledUntil === null || addDays(bundledUntil, 1) < from ? from : addDays(bundledUntil, 1)
  const tailTo = to < today ? to : today
  if (tailFrom > tailTo) return rates
  for (const chunk of await Promise.all(chunks(tailFrom, tailTo).map(([start, end]) => loadTail(start, end)))) {
    Object.assign(rates, chunk)
  }
  return rates
}

/** The rate of `date`, or of the closest earlier date present; null when there is none. */
export function rateOn(rates: Record<string, number>, date: string): number | null {
  const exact = rates[date]
  if (exact !== undefined) return exact
  let best: string | null = null
  for (const day of Object.keys(rates)) {
    if (day < date && (best === null || day > best)) best = day
  }
  return best === null ? null : rates[best]
}

async function loadYear(year: number) {
  try {
    const response = await fetch(`/fx/${year}.json`)
    if (!response.ok) return null
    const file = parseYearFile(await response.json())
    return file?.year === year ? file : null
  } catch {
    return null
  }
}

async function loadTail(from: string, to: string): Promise<Record<string, number>> {
  try {
    const response = await fetch(`/api/fx?${new URLSearchParams({ from, to })}`)
    if (!response.ok) return {}
    const body: unknown = await response.json()
    const rates = typeof body === 'object' && body !== null && 'rates' in body ? body.rates : null
    if (typeof rates !== 'object' || rates === null) return {}
    const result: Record<string, number> = {}
    for (const [date, rate] of Object.entries(rates)) {
      if (date >= from && date <= to && isRate(rate)) result[date] = rate
    }
    return result
  } catch {
    return {}
  }
}

function chunks(from: string, to: string): [string, string][] {
  const result: [string, string][] = []
  for (let start = from; start <= to; start = addDays(start, FX_API_MAX_DAYS)) {
    const end = addDays(start, FX_API_MAX_DAYS - 1)
    result.push([start, end > to ? to : end])
  }
  return result
}
