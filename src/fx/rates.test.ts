import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadRates, rateOn } from './rates.ts'
import type { FxYearFile } from './series.ts'

const file2025: FxYearFile = { year: 2025, start: '2025-12-30', source: 'test', downloaded: '2026-01-01', venta: [500, 501] }
const file2026: FxYearFile = { year: 2026, start: '2026-01-01', source: 'test', downloaded: '2026-01-03', venta: [502, 503, 504] }

function answer(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

/** Serves the given year files and hands `/api/fx` calls to `api`. */
function serve(files: FxYearFile[], api: (url: URL) => Response | Promise<Response>) {
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'https://wrapped.example')
    const year = /^\/fx\/(\d{4})\.json$/.exec(url.pathname)?.[1]
    if (year) {
      const file = files.find((f) => f.year === Number(year))
      return file ? answer(file) : new Response('missing', { status: 404 })
    }
    if (url.pathname === '/api/fx') return api(url)
    throw new Error(`unexpected ${url}`)
  })
  vi.stubGlobal('fetch', fetcher)
  return fetcher
}

beforeEach(() => {
  // Noon in Costa Rica on 6 January 2026.
  vi.useFakeTimers({ now: new Date('2026-01-06T18:00:00Z'), toFake: ['Date'] })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('rateOn', () => {
  const rates = { '2026-01-02': 503, '2026-01-05': 506 }

  it('returns the rate of the exact day', () => {
    expect(rateOn(rates, '2026-01-05')).toBe(506)
  })

  it('falls back to the closest earlier day across a gap', () => {
    expect(rateOn(rates, '2026-01-04')).toBe(503)
    expect(rateOn(rates, '2026-01-09')).toBe(506)
  })

  it('is null before the first entry', () => {
    expect(rateOn(rates, '2026-01-01')).toBeNull()
    expect(rateOn({}, '2026-01-01')).toBeNull()
  })
})

describe('loadRates', () => {
  it('joins two years of files and asks the API only for the days after the last bundled one', async () => {
    const api = vi.fn((url: URL) => {
      expect(url.searchParams.get('from')).toBe('2026-01-04')
      expect(url.searchParams.get('to')).toBe('2026-01-05')
      return answer({ rates: { '2026-01-04': 505, '2026-01-05': 506 } })
    })
    serve([file2025, file2026], api)

    expect(await loadRates('2025-12-31', '2026-01-05')).toEqual({
      '2025-12-31': 501,
      '2026-01-01': 502,
      '2026-01-02': 503,
      '2026-01-03': 504,
      '2026-01-04': 505,
      '2026-01-05': 506,
    })
    expect(api).toHaveBeenCalledTimes(1)
  })

  it('does not call the API when the files cover the range', async () => {
    const api = vi.fn(() => answer({ rates: {} }))
    serve([file2025, file2026], api)
    expect(await loadRates('2025-12-30', '2026-01-02')).toEqual({ '2025-12-30': 500, '2025-12-31': 501, '2026-01-01': 502, '2026-01-02': 503 })
    expect(api).not.toHaveBeenCalled()
  })

  it('stops the tail at today, even when the range runs later', async () => {
    const api = vi.fn((url: URL) => {
      expect(url.searchParams.get('to')).toBe('2026-01-06')
      return answer({ rates: { '2026-01-04': 505 } })
    })
    serve([file2026], api)
    expect(await loadRates('2026-01-03', '2026-03-31')).toEqual({ '2026-01-03': 504, '2026-01-04': 505 })
  })

  it('returns what the files gave when the API fails', async () => {
    serve([file2025, file2026], () => answer({ error: 'upstream' }, 502))
    expect(await loadRates('2026-01-02', '2026-01-05')).toEqual({ '2026-01-02': 503, '2026-01-03': 504 })

    serve([file2026], () => Promise.reject(new TypeError('offline')))
    expect(await loadRates('2026-01-02', '2026-01-05')).toEqual({ '2026-01-02': 503, '2026-01-03': 504 })
  })

  it('does not throw for a missing year', async () => {
    serve([file2026], () => answer({ error: 'upstream' }, 502))
    expect(await loadRates('2025-12-30', '2026-01-01')).toEqual({ '2026-01-01': 502 })
  })

  it('requests only the bundled files when the API is off, leaving later days to the last bundled rate', async () => {
    const api = vi.fn(() => answer({ rates: { '2026-01-04': 505, '2026-01-05': 506 } }))
    const fetcher = serve([file2025, file2026], api)

    const rates = await loadRates('2025-12-31', '2026-01-05', { api: false })

    expect(rates).toEqual({ '2025-12-31': 501, '2026-01-01': 502, '2026-01-02': 503, '2026-01-03': 504 })
    expect(rateOn(rates, '2026-01-05')).toBe(504)
    expect(api).not.toHaveBeenCalled()
    expect(fetcher.mock.calls.map(([input]) => String(input))).toEqual(['/fx/2025.json', '/fx/2026.json'])
  })
})
