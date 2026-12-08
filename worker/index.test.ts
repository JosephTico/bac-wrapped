import { afterEach, describe, expect, it, vi } from 'vitest'
import { MAX_MERCHANTS_PER_REQUEST } from '../src/ai/types.ts'
import type { Digest, MerchantQuery } from '../src/ai/types.ts'
import type { Narrative } from "../src/insights/types.ts"
import worker from './index.ts'
import { OPENROUTER_URL } from './openrouter.ts'

const ORIGIN = 'https://wrapped.example'

function makeEnv(overrides: Partial<Env> = {}) {
  // Storage that fails the test on any write, and on any read outside the public exchange rates.
  const kv = {
    get: vi.fn(async (key: string) => {
      if (!key.startsWith('fx:')) throw new Error(`unexpected KV read: ${key}`)
      return null
    }),
    put: vi.fn(async (key: string) => {
      throw new Error(`unexpected KV write: ${key}`)
    }),
  }
  const allow = { limit: vi.fn(async () => ({ success: true })) }
  const env = {
    FX_RATES: kv,
    ENRICH_LIMITER: allow,
    NARRATE_LIMITER: allow,
    ASSETS: { fetch: vi.fn(async () => new Response('asset')) },
    AI_MODELS: {
      enrich: [
        { model: 'primary/enrich', effort: 'none' },
        { model: 'fallback/enrich', effort: 'minimal' },
      ],
      narrate: [{ model: 'primary/narrate', effort: 'none' }],
    },
    ALLOWED_ORIGINS: '',
    OPENROUTER_API_KEY: 'test-key',
    ...overrides,
  } as unknown as Env
  return { env, kv }
}

function makeCtx() {
  const pending: Promise<unknown>[] = []
  const ctx = { waitUntil: (p: Promise<unknown>) => pending.push(p), passThroughOnException() {} } as unknown as ExecutionContext
  return { ctx, settle: () => Promise.all(pending) }
}

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, 'cf-connecting-ip': '203.0.113.9', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

function completion(content: unknown) {
  return new Response(
    JSON.stringify({
      model: 'primary/enrich',
      provider: 'Test',
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(content) } }],
      usage: { prompt_tokens: 10, completion_tokens: 5, cost: 0.0001 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  )
}

const uber: MerchantQuery = { key: 'uber', descriptors: ['DLC*UBER RIDES_ SAN'], place: 'JOSE_ CRI', currencies: ['CRC'] }
const netflix: MerchantQuery = { key: 'netflix', descriptors: ['NETFLIX.COM'], place: '800-123-4567', currencies: ['USD'] }
const uberInfo = { key: 'uber', name: 'Uber', category: 'transport', online: false, country: 'CR', city: 'San José' }
const netflixInfo = { key: 'netflix', name: 'Netflix', category: 'streaming', online: true, country: null, city: null }

const digest: Digest = {
  year: 2026,
  months: 2,
  totals: { purchases: '21-50', merchants: '6-20', activeDayShare: 0.5 },
  topMerchants: [{ name: 'Automercado', category: 'groceries', visits: '6-20', spendShare: 0.24 }],
  mostVisited: [{ name: 'Uber', visits: '6-20' }],
  categories: [{ id: 'groceries', label: 'Súper', purchases: '6-20', spendShare: 0.24 }],
  monthly: [
    { month: '2026-01', spendShare: 0.4, topMerchant: 'Automercado', topCategory: 'groceries', merchants: ['Automercado', 'Café Rojo'], abroad: null },
    { month: '2026-02', spendShare: 0.6, topMerchant: 'Uber', topCategory: 'transport', merchants: ['Uber'], abroad: 'Madrid, España' },
  ],
  peakMonth: '2026-02',
  quietestMonth: '2026-01',
  weekdays: { shares: [0.1, 0.1, 0.1, 0.1, 0.3, 0.2, 0.1], busiest: 4, weekendShare: 0.3 },
  paydayMultiplier: null,
  biggestPurchase: null,
  bigNight: null,
  subscriptions: ['Netflix'],
  travel: [],
  sinpe: null,
  salary: null,
}

const narrative = {
  persona: { title: 'Team súper', reason: 'Automercado fue tu segunda casa.' },
  eras: [
    { month: '2026-01', name: 'La era del súper' },
    { month: '2026-07', name: 'Un mes que no existe' },
  ],
  observations: ['Uber ya te conoce por nombre.'],
  forecast: 'El otro año, más súper.',
}

// Test requests carry no `cf` object; the handler reads none of it.
const handle = (request: Request, env: Env, ctx: ExecutionContext) => worker.fetch(request as Parameters<typeof worker.fetch>[0], env, ctx)

afterEach(() => vi.unstubAllGlobals())

describe('routing and guards', () => {
  it('serves non-API paths from the assets binding', async () => {
    const { env } = makeEnv()
    const response = await handle(new Request(`${ORIGIN}/stories`), env, makeCtx().ctx)
    expect(await response.text()).toBe('asset')
  })

  it('rejects cross-origin and origin-less callers', async () => {
    const { env } = makeEnv()
    const foreign = await handle(post('/api/enrich', { merchants: [uber] }, { origin: 'https://evil.example' }), env, makeCtx().ctx)
    expect(foreign.status).toBe(403)
    const bare = new Request(`${ORIGIN}/api/enrich`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    expect((await handle(bare, env, makeCtx().ctx)).status).toBe(403)
  })

  it('accepts an extra origin from ALLOWED_ORIGINS', async () => {
    const { env } = makeEnv({ ALLOWED_ORIGINS: 'http://localhost:5173' })
    vi.stubGlobal('fetch', vi.fn(async () => completion({ merchants: [uberInfo] })))
    const response = await handle(post('/api/enrich', { merchants: [uber] }, { origin: 'http://localhost:5173' }), env, makeCtx().ctx)
    expect(response.status).toBe(200)
  })

  it('answers 429 rate-limited when the limiter refuses', async () => {
    const { env } = makeEnv({ ENRICH_LIMITER: { limit: async () => ({ success: false }) } as unknown as RateLimit })
    const response = await handle(post('/api/enrich', { merchants: [uber] }), env, makeCtx().ctx)
    expect(response.status).toBe(429)
    expect(await response.json()).toEqual({ error: 'rate-limited' })
  })
})

describe('body validation', () => {
  const cases: [string, unknown][] = [
    ['no merchants', { merchants: [] }],
    ['too many merchants', { merchants: Array.from({ length: MAX_MERCHANTS_PER_REQUEST + 1 }, (_, i) => ({ ...uber, key: `k${i}` })) }],
    ['descriptor too long', { merchants: [{ ...uber, descriptors: ['X'.repeat(81)] }] }],
    ['too many descriptors', { merchants: [{ ...uber, descriptors: ['A', 'B', 'C', 'D'] }] }],
    ['repeated key', { merchants: [uber, uber] }],
    ['bad currency', { merchants: [{ ...uber, currencies: ['EUR'] }] }],
    ['not JSON', '{"merchants": ['],
  ]
  it.each(cases)('rejects %s with 400 bad-request', async (_, body) => {
    const { env } = makeEnv()
    const upstream = vi.fn()
    vi.stubGlobal('fetch', upstream)
    const response = await handle(post('/api/enrich', body), env, makeCtx().ctx)
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'bad-request' })
    expect(upstream).not.toHaveBeenCalled()
  })

  it('rejects a body over the size cap before parsing it', async () => {
    const { env } = makeEnv()
    const huge = JSON.stringify({ merchants: [uber], pad: 'x'.repeat(60_000) })
    const response = await handle(post('/api/enrich', huge), env, makeCtx().ctx)
    expect(response.status).toBe(400)
  })

  it('rejects a missing digest or an oversized memo list', async () => {
    const { env } = makeEnv()
    const missing = await handle(post('/api/narrate', {}), env, makeCtx().ctx)
    expect(missing.status).toBe(400)
    const memos = { ...digest, sinpe: { sent: '1', received: '1', blankShare: 0, memos: Array.from({ length: 41 }, () => 'birras') } }
    const long = await handle(post('/api/narrate', { digest: memos }), env, makeCtx().ctx)
    expect(long.status).toBe(400)
  })
})

describe('OpenRouter request', () => {
  it('sends strict structured output, private providers, low reasoning and a token cap', async () => {
    const { env } = makeEnv()
    const upstream = vi.fn(async (_url: string, _init: RequestInit) => completion({ merchants: [uberInfo] }))
    vi.stubGlobal('fetch', upstream)
    await handle(post('/api/enrich', { merchants: [uber] }), env, makeCtx().ctx)

    const [url, init] = upstream.mock.calls[0]
    expect(url).toBe(OPENROUTER_URL)
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer test-key')
    const body = JSON.parse(init.body as string)
    expect(body.model).toBe('primary/enrich')
    expect(body.response_format.type).toBe('json_schema')
    expect(body.response_format.json_schema.strict).toBe(true)
    expect(body.provider).toEqual({ data_collection: 'deny', zdr: true, require_parameters: true })
    expect(body.reasoning.effort).toBe('none')
    expect(body.max_tokens).toBeGreaterThan(0)
    expect(body.messages[1].content).toContain('DLC*UBER RIDES_ SAN')
  })

  it('falls back to the second model when the first fails, then 502s when both fail', async () => {
    const { env } = makeEnv()
    const upstream = vi
      .fn()
      .mockResolvedValueOnce(new Response('{"error":{"message":"down"}}', { status: 503 }))
      .mockResolvedValueOnce(completion({ merchants: [uberInfo] }))
    vi.stubGlobal('fetch', upstream)
    const ok = await handle(post('/api/enrich', { merchants: [uber] }), env, makeCtx().ctx)
    expect(ok.status).toBe(200)
    expect(JSON.parse(upstream.mock.calls[1][1].body).model).toBe('fallback/enrich')
    expect(JSON.parse(upstream.mock.calls[1][1].body).reasoning.effort).toBe('minimal')

    vi.stubGlobal('fetch', vi.fn(async () => completion({ nothing: true })))
    const failed = await handle(post('/api/enrich', { merchants: [uber] }), makeEnv().env, makeCtx().ctx)
    expect(failed.status).toBe(502)
    expect(await failed.json()).toEqual({ error: 'upstream' })
  })

  it('logs and reports upstream errors without any text that came back from upstream', async () => {
    const { env } = makeEnv()
    const marker = 'SECRET-MERCHANT-MARKER'
    const logs = vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 400, message: `Rejected prompt: ${marker}` } }), { status: 400 }))
        .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'provider_error', message: `quoted ${marker}` } }), { status: 200 })),
    )
    const response = await handle(post('/api/enrich', { merchants: [uber] }), env, makeCtx().ctx)
    expect(response.status).toBe(502)
    const body = await response.text()
    const lines = logs.mock.calls.map((call) => String(call[0]))
    logs.mockRestore()
    expect(body).not.toContain(marker)
    expect(lines.some((line) => line.includes('HTTP 400 (code 400)'))).toBe(true)
    expect(lines.some((line) => line.includes('provider error (code provider_error)'))).toBe(true)
    for (const line of lines) expect(line).not.toContain(marker)
  })

  it('logs no merchant descriptor, name or narrative text on a successful enrich or narrate', async () => {
    const { env } = makeEnv()
    const marker = 'ZQXMARKER'
    const logs = vi.spyOn(console, 'log').mockImplementation(() => {})
    const query = { key: `k-${marker}`, descriptors: [`SODA ${marker}_ SAN`], place: `${marker}_ CRI`, currencies: ['CRC'] }
    const info = { key: query.key, name: `Soda ${marker}`, category: 'restaurants', online: false, country: 'CR', city: 'San José' }
    vi.stubGlobal('fetch', vi.fn(async () => completion({ merchants: [info] })))
    expect((await handle(post('/api/enrich', { merchants: [query] }), env, makeCtx().ctx)).status).toBe(200)
    vi.stubGlobal('fetch', vi.fn(async () => completion({ ...narrative, observations: [`${marker} ya te conoce.`, 'Fuiste 37 veces.'] })))
    const withMemo = { ...digest, sinpe: { sent: '1', received: '1', blankShare: 0, memos: [marker] } }
    expect((await handle(post('/api/narrate', { digest: withMemo }), env, makeCtx().ctx)).status).toBe(200)
    const lines = logs.mock.calls.map((call) => String(call[0]))
    logs.mockRestore()
    expect(lines.length).toBeGreaterThan(0)
    for (const line of lines) expect(line).not.toContain(marker)
  })

  it('sends temperature and seed only for a model configured with them', async () => {
    const models = {
      enrich: [
        { model: 'primary/enrich', effort: 'none', temperature: 0, seed: 42 },
        { model: 'fallback/enrich', effort: 'minimal' },
      ],
      narrate: [{ model: 'primary/narrate', effort: 'none' }],
    }
    const { env } = makeEnv({ AI_MODELS: models } as Partial<Env>)
    const upstream = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 503 }))
      .mockResolvedValueOnce(completion({ merchants: [uberInfo] }))
    vi.stubGlobal('fetch', upstream)
    await handle(post('/api/enrich', { merchants: [uber] }), env, makeCtx().ctx)
    const primary = JSON.parse(upstream.mock.calls[0][1].body as string)
    const fallback = JSON.parse(upstream.mock.calls[1][1].body as string)
    expect([primary.temperature, primary.seed]).toEqual([0, 42])
    expect(fallback).not.toHaveProperty('temperature')
    expect(fallback).not.toHaveProperty('seed')
  })

  it.each([
    ['a temperature that is not a number', { temperature: '0' }],
    ['a temperature out of range', { temperature: 3 }],
    ['a seed that is not an integer', { seed: 1.5 }],
  ])('answers 503 unavailable for a model configured with %s', async (_, extra) => {
    const models = { enrich: [{ model: 'primary/enrich', effort: 'none', ...extra }], narrate: [{ model: 'primary/narrate', effort: 'none' }] }
    const { env } = makeEnv({ AI_MODELS: models } as Partial<Env>)
    const upstream = vi.fn()
    vi.stubGlobal('fetch', upstream)
    const response = await handle(post('/api/enrich', { merchants: [uber] }), env, makeCtx().ctx)
    expect(response.status).toBe(503)
    expect(upstream).not.toHaveBeenCalled()
  })

  it('answers 503 unavailable when the key is missing', async () => {
    const { env } = makeEnv({ OPENROUTER_API_KEY: '' })
    const response = await handle(post('/api/enrich', { merchants: [uber] }), env, makeCtx().ctx)
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: 'unavailable' })
  })
})

describe('nothing is stored', () => {
  it('asks the model for every merchant, every time, and never touches storage', async () => {
    const { env, kv } = makeEnv()
    const upstream = vi.fn(async (_url: string, _init: RequestInit) => completion({ merchants: [uberInfo, netflixInfo] }))
    vi.stubGlobal('fetch', upstream)
    for (let round = 0; round < 2; round++) {
      const { ctx, settle } = makeCtx()
      const response = await handle(post('/api/enrich', { merchants: [uber, netflix] }), env, ctx)
      await settle()
      expect(await response.json()).toEqual({ merchants: [uberInfo, netflixInfo] })
    }
    expect(upstream).toHaveBeenCalledTimes(2)
    const { ctx, settle } = makeCtx()
    vi.stubGlobal('fetch', vi.fn(async () => completion(narrative)))
    expect((await handle(post('/api/narrate', { digest }), env, ctx)).status).toBe(200)
    await settle()
    expect(kv.put).not.toHaveBeenCalled()
    expect(kv.get).not.toHaveBeenCalled()
  })

  it('drops entries for keys that were not asked and clears places for online merchants', async () => {
    const { env } = makeEnv()
    const sloppy = [{ ...netflixInfo, country: 'US', city: 'Los Gatos' }, { ...uberInfo, key: 'injected' }]
    vi.stubGlobal('fetch', vi.fn(async () => completion({ merchants: sloppy })))
    const response = await handle(post('/api/enrich', { merchants: [netflix] }), env, makeCtx().ctx)
    expect(await response.json()).toEqual({ merchants: [netflixInfo] })
  })
})

describe('narrate', () => {
  it('returns a narrative keyed by the digest months only', async () => {
    const { env } = makeEnv()
    vi.stubGlobal('fetch', vi.fn(async () => completion(narrative)))
    const response = await handle(post('/api/narrate', { digest }), env, makeCtx().ctx)
    expect(response.status).toBe(200)
    const body = (await response.json()) as { narrative: Narrative }
    expect(body.narrative.eras).toEqual({ '2026-01': 'La era del súper' })
    expect(body.narrative).not.toHaveProperty('teasers')
    expect(body.narrative.persona?.title).toBe('Team súper')
  })

  it('logs how many observations the checks dropped, as numbers only', async () => {
    const { env } = makeEnv()
    const logs = vi.spyOn(console, 'log').mockImplementation(() => {})
    const observations = ['Uber ya te conoce por nombre.', 'Fuiste 37 veces.', 'Gastaste 12 000.']
    vi.stubGlobal('fetch', vi.fn(async () => completion({ ...narrative, observations })))
    const response = await handle(post('/api/narrate', { digest }), env, makeCtx().ctx)
    const lines = logs.mock.calls.map((call) => String(call[0]))
    logs.mockRestore()
    expect(response.status).toBe(200)
    expect(lines).toContain(JSON.stringify({ event: 'narrate-dropped', observations: 2, eras: 1 }))
  })

  it('answers 200 with a null forecast instead of failing the request', async () => {
    const { env } = makeEnv()
    const upstream = vi.fn(async () => completion({ ...narrative, forecast: 'El otro año, 300 viajes.' }))
    vi.stubGlobal('fetch', upstream)
    const response = await handle(post('/api/narrate', { digest }), env, makeCtx().ctx)
    expect(response.status).toBe(200)
    const body = (await response.json()) as { narrative: Narrative }
    expect(body.narrative.forecast).toBeNull()
    expect(body.narrative.observations).toEqual(['Uber ya te conoce por nombre.'])
    expect(upstream).toHaveBeenCalledTimes(1)
  })
})
