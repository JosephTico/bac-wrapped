import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import worker from './index.ts'

const ORIGIN = 'https://wrapped.example'

function makeEnv() {
  const store = new Map<string, string>()
  const kv = {
    get: vi.fn(async (key: string) => {
      const value = store.get(key)
      return value === undefined ? null : JSON.parse(value)
    }),
    put: vi.fn(async (key: string, value: string) => {
      store.set(key, value)
    }),
  }
  const env = { MERCHANTS: kv, ALLOWED_ORIGINS: 'http://localhost:5173', ASSETS: { fetch: vi.fn() } } as unknown as Env
  return { env, store, kv }
}

function makeCtx() {
  const pending: Promise<unknown>[] = []
  const ctx = { waitUntil: (p: Promise<unknown>) => pending.push(p), passThroughOnException() {} } as unknown as ExecutionContext
  return { ctx, settle: () => Promise.all(pending) }
}

/** Workers type incoming requests with `cf` properties a test `Request` does not have. */
function get(query: string, headers: Record<string, string> = { origin: ORIGIN }, method = 'GET') {
  return new Request(`${ORIGIN}/api/fx?${query}`, { method, headers }) as Parameters<typeof worker.fetch>[0]
}

/** Frankfurter-shaped answer with one rate per listed day. */
function upstreamAnswer(rates: Record<string, number>) {
  const body = Object.entries(rates).map(([date, rate]) => ({ date, base: 'USD', quote: 'CRC', rate }))
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
}

const SOURCE = {
  '2026-11-27': 446.1,
  '2026-11-28': 446.1,
  '2026-11-29': 446.1,
  '2026-11-30': 446.5,
  // 2026-12-01 skipped by the source.
  '2026-12-02': 445.39,
  '2026-12-03': 445.01,
  '2026-12-04': 444.44,
}

beforeEach(() => {
  // 4 December 2026, 10:00 in Costa Rica.
  vi.useFakeTimers({ now: new Date('2026-12-04T16:00:00Z'), toFake: ['Date'] })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('GET /api/fx', () => {
  it('fetches a miss from the source, carries skipped days, then serves past days from KV', async () => {
    const upstream = vi.fn(async (_input: RequestInfo | URL) => upstreamAnswer(SOURCE))
    vi.stubGlobal('fetch', upstream)
    const { env, store } = makeEnv()
    const first = makeCtx()

    const response = await worker.fetch(get('from=2026-11-30&to=2026-12-03'), env, first.ctx)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      rates: { '2026-11-30': 446.5, '2026-12-01': 446.5, '2026-12-02': 445.39, '2026-12-03': 445.01 },
    })
    const asked = new URL(String(upstream.mock.calls[0][0]))
    expect(asked.origin + asked.pathname).toBe('https://api.frankfurter.dev/v2/rates')
    expect(asked.searchParams.get('providers')).toBe('bccr')
    expect(asked.searchParams.get('to')).toBe('2026-12-03')
    await first.settle()
    expect(JSON.parse(store.get('fx:2026-12') ?? '{}')).toEqual({ '2026-12-01': 446.5, '2026-12-02': 445.39, '2026-12-03': 445.01 })

    upstream.mockClear()
    const second = makeCtx()
    const cached = await worker.fetch(get('from=2026-12-01&to=2026-12-03'), env, second.ctx)
    expect(await cached.json()).toEqual({ rates: { '2026-12-01': 446.5, '2026-12-02': 445.39, '2026-12-03': 445.01 } })
    expect(upstream).not.toHaveBeenCalled()
  })

  it('asks the source for today and does not cache it', async () => {
    const upstream = vi.fn(async () => upstreamAnswer(SOURCE))
    vi.stubGlobal('fetch', upstream)
    const { env, store } = makeEnv()
    const { ctx, settle } = makeCtx()
    store.set('fx:2026-12', JSON.stringify({ '2026-12-03': 445.01 }))

    const response = await worker.fetch(get('from=2026-12-03&to=2026-12-04'), env, ctx)
    expect(await response.json()).toEqual({ rates: { '2026-12-03': 445.01, '2026-12-04': 444.44 } })
    expect(upstream).toHaveBeenCalledTimes(1)
    await settle()
    expect(JSON.parse(store.get('fx:2026-12') ?? '{}')['2026-12-04']).toBeUndefined()
  })

  it('accepts up to 400 days and rejects more, future days and bad dates', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => upstreamAnswer(SOURCE)))
    const { env } = makeEnv()
    const status = async (query: string) => (await worker.fetch(get(query), env, makeCtx().ctx)).status

    expect(await status('from=2025-10-31&to=2026-12-04')).toBe(200)
    expect(await status('from=2025-10-30&to=2026-12-04')).toBe(400)
    expect(await status('from=2026-12-01&to=2026-12-05')).toBe(400)
    expect(await status('from=2026-12-03&to=2026-12-01')).toBe(400)
    expect(await status('from=2026-02-30&to=2026-03-01')).toBe(400)
    expect(await status('from=2026-12-01')).toBe(400)
    expect(await status('from=1%2F12%2F2026&to=2026-12-02')).toBe(400)
  })

  it('answers upstream when the source fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 503 })))
    const { env, kv } = makeEnv()
    const response = await worker.fetch(get('from=2026-12-01&to=2026-12-03'), env, makeCtx().ctx)
    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ error: 'upstream' })
    expect(kv.put).not.toHaveBeenCalled()
  })

  it('takes GET only, from allowed origins or the same site', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => upstreamAnswer(SOURCE)))
    const { env } = makeEnv()
    const query = 'from=2026-12-02&to=2026-12-03'
    const send = async (headers: Record<string, string>, method = 'GET') =>
      (await worker.fetch(get(query, headers, method), env, makeCtx().ctx)).status

    const post = await worker.fetch(get(query, { origin: ORIGIN }, 'POST'), env, makeCtx().ctx)
    expect(post.status).toBe(405)
    expect(post.headers.get('allow')).toBe('GET')
    expect(await send({ origin: 'https://evil.example' })).toBe(403)
    expect(await send({})).toBe(403)
    expect(await send({ 'sec-fetch-site': 'cross-site' })).toBe(403)
    expect(await send({ 'sec-fetch-site': 'same-origin' })).toBe(200)
    expect(await send({ origin: 'http://localhost:5173' })).toBe(200)
  })
})
