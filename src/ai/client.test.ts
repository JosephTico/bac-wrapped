import { afterEach, describe, expect, it, vi } from 'vitest'
import { AiError, enrichMerchants, narrate } from './client'
import type { Digest, MerchantQuery } from './types'

const queries: MerchantQuery[] = Array.from({ length: 130 }, (_, i) => ({
  key: `m${i}`,
  descriptors: [`SHOP ${i}`],
  place: 'SAN JOSE_CRI',
  currencies: ['CRC'],
}))

function answer(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

function echoMerchants(init: RequestInit) {
  const { merchants } = JSON.parse(init.body as string) as { merchants: MerchantQuery[] }
  return answer({
    merchants: merchants.map((m) => ({ key: m.key, name: m.key, category: 'other', online: false, country: 'CR', city: null })),
  })
}

afterEach(() => vi.unstubAllGlobals())

describe('enrichMerchants', () => {
  it('sends chunks of at most 30, at most four at a time, and reports progress', async () => {
    let inFlight = 0
    let peak = 0
    const sizes: number[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_path: string, init: RequestInit) => {
        inFlight++
        peak = Math.max(peak, inFlight)
        sizes.push(JSON.parse(init.body as string).merchants.length)
        await Promise.resolve()
        inFlight--
        return echoMerchants(init)
      }),
    )
    const progress: [number, number][] = []
    const result = await enrichMerchants(queries, (done, total) => progress.push([done, total]))
    expect(sizes.sort((a, b) => b - a)).toEqual([30, 30, 30, 30, 10])
    expect(peak).toBeLessThanOrEqual(4)
    expect(result).toHaveLength(130)
    expect(progress[0]).toEqual([0, 130])
    expect(progress.at(-1)).toEqual([130, 130])
  })

  it('returns what succeeded when some chunks fail', async () => {
    let call = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_path: string, init: RequestInit) => (call++ === 1 ? answer({ error: 'upstream' }, 502) : echoMerchants(init))),
    )
    const result = await enrichMerchants(queries)
    // Lanes start chunks in order, so the second call carries m30..m59.
    expect(result).toHaveLength(100)
    expect(result.some((m) => m.key === "m30")).toBe(false)
  })

  it('rejects with the API error code only when every chunk failed', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer({ error: 'rate-limited' }, 429)))
    await expect(enrichMerchants(queries)).rejects.toMatchObject({ name: 'AiError', code: 'rate-limited' })
  })

  it('resolves empty without a request when there is nothing to ask', async () => {
    const upstream = vi.fn()
    vi.stubGlobal('fetch', upstream)
    expect(await enrichMerchants([])).toEqual([])
    expect(upstream).not.toHaveBeenCalled()
  })
})

describe('narrate', () => {
  const digest = { year: 2026 } as Digest

  it('returns the narrative and posts digest and tone', async () => {
    const narrative = { persona: { title: 'T', reason: 'R' }, teasers: {}, eras: {}, observations: ['o'], forecast: 'f' }
    const upstream = vi.fn(async (_path: string, _init: RequestInit) => answer({ narrative }))
    vi.stubGlobal('fetch', upstream)
    expect(await narrate(digest, 'roast')).toEqual(narrative)
    expect(upstream.mock.calls[0][0]).toBe('/api/narrate')
    expect(JSON.parse(upstream.mock.calls[0][1].body as string)).toEqual({ digest, tone: 'roast' })
  })

  it('rejects with AiError on failure, including network errors', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer({ error: 'upstream' }, 502)))
    await expect(narrate(digest, 'hype')).rejects.toMatchObject({ code: 'upstream' })
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))))
    await expect(narrate(digest, 'hype')).rejects.toBeInstanceOf(AiError)
  })
})
