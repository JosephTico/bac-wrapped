import { afterEach, describe, expect, it, vi } from 'vitest'
import { EXTRACT_LIMITS } from '../src/ai/extract-contract.ts'
import worker from './index.ts'
import { compactRow, emptyWithTotals, extractSystemPrompt, parseExtractAnswer } from './extract.ts'

const ORIGIN = 'https://wrapped.example'
const MODELS = {
  extractText: [
    { model: 'text/first', effort: 'none' },
    { model: 'text/second', effort: 'low' },
  ],
  extractImages: [
    { model: 'images/first', effort: 'none' },
    { model: 'images/second', effort: 'none' },
  ],
}

function makeEnv(limit = true) {
  const limiter = { limit: vi.fn(async () => ({ success: limit })) }
  const kv = {
    get: vi.fn(async (key: string) => {
      throw new Error(`unexpected KV read: ${key}`)
    }),
    put: vi.fn(async (key: string) => {
      throw new Error(`unexpected KV write: ${key}`)
    }),
  }
  const env = {
    FX_RATES: kv,
    EXTRACT_LIMITER: limiter,
    ENRICH_LIMITER: limiter,
    NARRATE_LIMITER: limiter,
    ASSETS: { fetch: vi.fn() },
    AI_MODELS: MODELS,
    ALLOWED_ORIGINS: '',
    OPENROUTER_API_KEY: 'test-key',
  } as unknown as Env
  return { env, limiter, kv }
}

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext

function post(body: unknown, ip = '203.0.113.7') {
  return new Request(`${ORIGIN}/api/extract`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, 'cf-connecting-ip': ip },
    body: JSON.stringify(body),
  }) as Parameters<typeof worker.fetch>[0]
}

const row = {
  date: '2026-03-15',
  amount: 350000,
  currency: 'CRC',
  direction: 'in',
  kind: 'payroll',
  description: 'PLANILLA EMPRESA EJEMPLO SA',
  counterparty: 'EMPRESA EJEMPLO SA',
  memo: null,
  card_last_digits: null,
  place: null,
  account_last_digits: '···4821',
}
const statement = {
  bank_name: 'Banco Ejemplo',
  statement_kind: 'bank-account',
  period_start: '2026-03-01',
  period_end: '2026-03-31',
  holder: ' ANA  MORA ',
  balances: [{ account_last_digits: '4821', currency: 'CRC', opening_balance: 150000, closing_balance: 412350.5, total_out: 87649.5, total_in: 350000 }],
  rows: [row],
}

function answer(content: unknown, finish = 'stop') {
  return new Response(
    JSON.stringify({
      model: 'm',
      provider: 'P',
      choices: [{ finish_reason: finish, message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }],
      usage: { prompt_tokens: 1, completion_tokens: 1, cost: 0.001 },
    }),
    { status: 200 },
  )
}

const text = { kind: 'text', pages: ['=== una página de prueba ===\n15/03 PLANILLA 350.000,00'], reading: 'first' }
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

afterEach(() => vi.unstubAllGlobals())

async function call(body: unknown, env = makeEnv().env) {
  const response = await worker.fetch(post(body), env, ctx)
  return { status: response.status, body: (await response.json()) as Record<string, unknown> }
}

describe('request validation and limits', () => {
  const cases: [string, unknown, number, string][] = [
    ['an unknown kind', { kind: 'pdf', pages: ['x'], reading: 'first' }, 400, 'bad-request'],
    ['an unknown field', { ...text, file: 'JVBERi0x' }, 400, 'bad-request'],
    ['a missing reading', { kind: 'text', pages: ['x'] }, 400, 'bad-request'],
    ['empty pages', { kind: 'text', pages: ['  '], reading: 'first' }, 400, 'bad-request'],
    ['too many pages', { kind: 'text', pages: Array.from({ length: EXTRACT_LIMITS.pages + 1 }, () => 'x'), reading: 'first' }, 413, 'too-many-pages'],
    ['a page over the cap', { kind: 'text', pages: ['x'.repeat(EXTRACT_LIMITS.charsPerPage + 1)], reading: 'first' }, 413, 'too-large'],
    ['text over the total cap', { kind: 'text', pages: Array.from({ length: 11 }, () => 'x'.repeat(19_000)), reading: 'first' }, 413, 'too-large'],
    ['an image type not accepted', { kind: 'images', images: [{ mime: 'application/pdf', data: PNG }], reading: 'first' }, 400, 'bad-request'],
    ['image data that is not base64', { kind: 'images', images: [{ mime: 'image/png', data: 'no base64!' }], reading: 'first' }, 400, 'bad-request'],
    ['a PDF sent as a PNG', { kind: 'images', images: [{ mime: 'image/png', data: 'JVBERi0xLjcKJeLjz9MK' }], reading: 'first' }, 400, 'bad-request'],
    ['too many images', { kind: 'images', images: Array.from({ length: EXTRACT_LIMITS.images + 1 }, () => ({ mime: 'image/png', data: PNG })), reading: 'first' }, 413, 'too-many-pages'],
    ['an image over the cap', { kind: 'images', images: [{ mime: 'image/png', data: PNG.slice(0, 12) + 'A'.repeat(2_000_000) }], reading: 'first' }, 413, 'too-large'],
  ]
  it.each(cases)('rejects %s without calling the model', async (_, body, status, code) => {
    const upstream = vi.fn()
    vi.stubGlobal('fetch', upstream)
    const result = await call(body)
    expect(result).toEqual({ status, body: { error: code } })
    expect(upstream).not.toHaveBeenCalled()
  })

  it('accepts JPEG, PNG and WebP images', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer({ statements: [statement] })))
    const jpeg = '/9j/4AAQSkZJRgABAQAAAQABAAD/2w=='
    const webp = 'UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA='
    const images = [{ mime: 'image/png', data: PNG }, { mime: 'image/jpeg', data: jpeg }, { mime: 'image/webp', data: webp }]
    expect((await call({ kind: 'images', images, reading: 'first' })).status).toBe(200)
  })
})

describe('models', () => {
  it('reads with the first or the second model of the pair, with each one’s effort', async () => {
    const upstream = vi.fn(async (_url: string, _init: RequestInit) => answer({ statements: [statement] }))
    vi.stubGlobal('fetch', upstream)
    await call(text)
    await call({ ...text, reading: 'second' })
    await call({ kind: 'images', images: [{ mime: 'image/png', data: PNG }], reading: 'first' })
    const bodies = upstream.mock.calls.map((c) => JSON.parse(c[1].body as string))
    expect(bodies.map((b) => [b.model, b.reasoning.effort])).toEqual([
      ['text/first', 'none'],
      ['text/second', 'low'],
      ['images/first', 'none'],
    ])
    for (const body of bodies) {
      expect(body.provider).toEqual({ data_collection: 'deny', zdr: true, require_parameters: true })
      expect(body.max_tokens).toBe(30_000)
      expect(body.response_format.json_schema.strict).toBe(true)
    }
  })

  it('tries the other model once on a provider error and says which one answered', async () => {
    const upstream = vi
      .fn()
      .mockResolvedValueOnce(new Response('{"error":{"code":502}}', { status: 502 }))
      .mockResolvedValueOnce(answer({ statements: [statement] }))
    vi.stubGlobal('fetch', upstream)
    const result = await call(text)
    expect(result.status).toBe(200)
    expect((result.body.extraction as { reading: string }).reading).toBe('second')
    expect(JSON.parse(upstream.mock.calls[1][1].body).model).toBe('text/second')

    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
    expect(await call(text)).toEqual({ status: 502, body: { error: 'upstream' } })
  })
})

describe('no file ever reaches the provider', () => {
  it('sends text as text and images as image parts, with no file part and no plugin', async () => {
    const upstream = vi.fn(async (_url: string, _init: RequestInit) => answer({ statements: [statement] }))
    vi.stubGlobal('fetch', upstream)
    await call(text)
    await call({ kind: 'images', images: [{ mime: 'image/png', data: PNG }], reading: 'second' })
    for (const [, init] of upstream.mock.calls) {
      const body = JSON.parse(init.body as string)
      expect(body).not.toHaveProperty('plugins')
      const raw = init.body as string
      expect(raw).not.toMatch(/"type":"file"|"file_data"|"file-parser"|application\/pdf/)
      for (const message of body.messages) {
        if (typeof message.content === 'string') continue
        for (const part of message.content) {
          expect(['text', 'image_url']).toContain(part.type)
          if (part.type === 'image_url') expect(part.image_url.url).toMatch(/^data:image\/(png|jpeg|webp);base64,/)
        }
      }
    }
    const textBody = JSON.parse(upstream.mock.calls[0][1].body as string)
    expect(textBody.messages[1].content).toContain('=== Page 1 ===')
  })
})

describe('answer validation', () => {
  it('drops and counts rows and balances that break the rules, and cleans the rest', () => {
    const bad = [
      { ...row, date: '2026-02-30' },
      { ...row, amount: -5 },
      { ...row, amount: Number.NaN },
      { ...row, kind: 'gift' },
      { ...row, description: '   ' },
    ]
    const parsed = parseExtractAnswer(
      {
        statements: [
          { ...statement, rows: [row, ...bad], balances: [...statement.balances, { ...statement.balances[0], currency: 'EUR' }] },
          { ...statement, period_end: '31/03/2026' },
        ],
      },
      'verbose',
    )!
    expect(parsed.dropped).toEqual({ rows: 5, balances: 1, statements: 1 })
    expect(parsed.statements).toHaveLength(1)
    expect(parsed.statements[0].holder).toBe('ANA MORA')
    expect(parsed.statements[0].rows).toEqual([{ ...row, account_last_digits: '4821' }])
    expect(parseExtractAnswer({ nope: true }, 'verbose')).toBeNull()
  })

  it('returns a statement page with no movements as a statement, not as not-a-statement', async () => {
    // Page 1 of an account statement is often only the summary: one statement, no rows.
    vi.stubGlobal('fetch', vi.fn(async () => answer({ statements: [{ ...statement, rows: [] }] })))
    const result = await call({ kind: 'images', images: [{ mime: 'image/png', data: PNG }], reading: 'first' })
    expect(result.status).toBe(200)
    expect((result.body.extraction as { statements: { rows: unknown[] }[] }).statements).toEqual([{ ...statement, holder: 'ANA MORA', rows: [], balances: statement.balances }])
  })

  it('counts statements that print movement totals but came back with no rows', () => {
    const empty = { ...statement, rows: [] }
    const summary = { ...statement, rows: [], balances: [{ ...statement.balances[0], total_out: null, total_in: 0 }] }
    expect(emptyWithTotals(parseExtractAnswer({ statements: [statement, empty, summary] }, 'verbose')!.statements)).toBe(1)
  })

  it('answers not-a-statement when the model finds none', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer({ statements: [] })))
    expect(await call(text)).toEqual({ status: 422, body: { error: 'not-a-statement' } })
  })
})

describe('length limit', () => {
  it('asks again in the compact shape on the same model and parses it into the same rows', async () => {
    const compact = { ...statement, rows: ['2026-03-15|350000.00|CRC|in|payroll|PLANILLA EMPRESA EJEMPLO SA|EMPRESA EJEMPLO SA||||4821', 'too|few'] }
    const upstream = vi
      .fn()
      .mockResolvedValueOnce(answer('{"statements":[{"bank_name":"Ban', 'length'))
      .mockResolvedValueOnce(answer({ statements: [compact] }))
    vi.stubGlobal('fetch', upstream)
    const result = await call(text)
    const extraction = result.body.extraction as { compact: boolean; statements: { rows: unknown[] }[]; dropped: { rows: number } }
    expect(result.status).toBe(200)
    expect(extraction.compact).toBe(true)
    expect(extraction.statements[0].rows).toEqual([{ ...row, account_last_digits: '4821' }])
    expect(extraction.dropped.rows).toBe(1)
    const second = JSON.parse(upstream.mock.calls[1][1].body as string)
    expect(second.model).toBe('text/first')
    expect(second.response_format.json_schema.schema.properties.statements.items.properties.rows.items).toEqual({ type: 'string' })
  })

  it('answers too-long when the compact answer is cut too, without trying the other model', async () => {
    const upstream = vi.fn(async () => answer('{"statem', 'length'))
    vi.stubGlobal('fetch', upstream)
    expect(await call(text)).toEqual({ status: 422, body: { error: 'too-long' } })
    expect(upstream).toHaveBeenCalledTimes(2)
  })

  it('never tells a text read about statements without movements, and tells an image read once', () => {
    expect(extractSystemPrompt('verbose', 'text')).not.toMatch(/no movements|empty `rows`/)
    expect(extractSystemPrompt('verbose', 'images')).toMatch(/summary or a cover page\) is still that statement/)
  })

  it('reads a compact row field by field', () => {
    expect(compactRow('2026-01-02|1,500.50|USD|out|purchase|TIENDA|||1234|MIAMI|1234')).toMatchObject({ amount: 1500.5, card_last_digits: '1234', place: 'MIAMI', memo: null })
    expect(compactRow('2026-01-02|1500|USD')).toBeNull()
  })
})

describe('rate limit', () => {
  it('limits per address before reading the body or calling the model', async () => {
    const { env, limiter } = makeEnv(false)
    const upstream = vi.fn()
    vi.stubGlobal('fetch', upstream)
    const response = await worker.fetch(post(text, '198.51.100.9'), env, ctx)
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('60')
    expect(limiter.limit).toHaveBeenCalledWith({ key: '198.51.100.9' })
    expect(upstream).not.toHaveBeenCalled()
  })
})

describe('logs', () => {
  it('carry no part of the request or of the answer, on success or failure', async () => {
    const marker = 'QZXMARKER'
    const logs = vi.spyOn(console, 'log').mockImplementation(() => {})
    const marked = { ...statement, holder: marker, rows: [{ ...row, description: `PAGO ${marker}` }] }
    vi.stubGlobal('fetch', vi.fn(async () => answer({ statements: [marked] })))
    await call({ kind: 'text', pages: [`linea ${marker}`], reading: 'first' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { code: 400, message: `bad ${marker}` } }), { status: 400 })))
    await call({ kind: 'text', pages: [`linea ${marker}`], reading: 'first' })
    await call({ kind: 'text', pages: [`linea ${marker}`], reading: 'first', [marker]: 1 })
    const lines = logs.mock.calls.map((c) => String(c[0]))
    logs.mockRestore()
    expect(lines.some((line) => line.includes('"event":"extract"') && line.includes('"emptyWithTotals":0'))).toBe(true)
    for (const line of lines) expect(line).not.toContain(marker)
  })
})
