import { afterEach, describe, expect, it, vi } from 'vitest'
import { TABLE_LIMITS } from '../src/ai/table-contract.ts'
import worker from './index.ts'
import { parseTableAnswer, tableMessages } from './table.ts'

const ORIGIN = 'https://wrapped.example'
const MODELS = {
  table: [
    { model: 'table/first', effort: 'none', temperature: 0 },
    { model: 'table/second', effort: 'none' },
  ],
}

function makeEnv(limit = true) {
  const limiter = { limit: vi.fn(async () => ({ success: limit })) }
  const env = {
    TABLE_LIMITER: limiter,
    EXTRACT_LIMITER: limiter,
    ENRICH_LIMITER: limiter,
    NARRATE_LIMITER: limiter,
    ASSETS: { fetch: vi.fn() },
    AI_MODELS: MODELS,
    ALLOWED_ORIGINS: '',
    OPENROUTER_API_KEY: 'test-key',
  } as unknown as Env
  return { env, limiter }
}

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext

function post(body: unknown, ip = '203.0.113.7') {
  return new Request(`${ORIGIN}/api/table`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, 'cf-connecting-ip': ip },
    body: JSON.stringify(body),
  }) as Parameters<typeof worker.fetch>[0]
}

const sample = {
  head: [
    ['Banco Ejemplo'],
    ['Fecha', 'Descripción', 'Débito', 'Crédito', 'Saldo'],
    ['02/03/2026', 'SINPE MOVIL ANA MORA', '17.400,00', '', '368.520,14'],
  ],
  tail: [
    ['31/03/2026', 'INTERESES GANADOS', '', '218,44', '703.680,26'],
    ['Totales', '', '418.391,27', '746.734,04', ''],
  ],
  rows: 40,
  examples: [
    ['10/03/2026', 'COMPRA SUPER EJEMPLO', '5.000,00', '', '363.520,14'],
    ['11/03/2026', 'DEVOLUCION TIENDA EJEMPLO', '', '1.990,00', '365.510,14'],
  ],
}
const request = { ...sample, reading: 'first' }

const amount = { layout: 'split', column: null, positive: null, out_column: 2, in_column: 3, direction_column: null, out_codes: [], in_codes: [], currency: null }
const output = {
  is_transaction_list: true,
  header_rows: [1],
  first_data_row: 2,
  last_data_row: 38,
  date_column: 0,
  date_order: 'dmy',
  description_columns: [1],
  amounts: [amount],
  decimal_mark: ',',
  thousands_mark: '.',
  currency_column: null,
  currency_codes: [],
  file_currency: 'CRC',
  balance_column: 4,
  reference_column: null,
  kind_column: null,
  kind_codes: [],
  card_column: null,
  product: 'bank-account',
  bank_name: ' Banco  Ejemplo ',
  account_last_digits: '···4821',
  example_kinds: [
    { example: 0, kind: 'purchase' },
    { example: 7, kind: 'fee' },
    { example: 0, kind: 'refund' },
  ],
}
const structure = {
  header_rows: [1],
  first_data_row: 2,
  last_data_row: 38,
  date_column: 0,
  date_order: 'dmy',
  description_columns: [1],
  amounts: [{ kind: 'split', out_column: 2, in_column: 3, currency: null }],
  decimal_mark: ',',
  thousands_mark: '.',
  currency_column: null,
  currency_codes: [],
  file_currency: 'CRC',
  balance_column: 4,
  reference_column: null,
  kind_column: null,
  kind_codes: [],
  card_column: null,
  product: 'bank-account',
  bank_name: 'Banco Ejemplo',
  account_last_digits: '4821',
  example_kinds: ['purchase', null],
}

function answer(content: unknown) {
  return new Response(
    JSON.stringify({
      model: 'm',
      provider: 'P',
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(content) } }],
      usage: { prompt_tokens: 1, completion_tokens: 1, cost: 0.0001 },
    }),
    { status: 200 },
  )
}

afterEach(() => vi.unstubAllGlobals())

async function call(body: unknown, env = makeEnv().env) {
  const response = await worker.fetch(post(body), env, ctx)
  return { status: response.status, body: (await response.json()) as Record<string, unknown> }
}

describe('request validation and limits', () => {
  const wide = Array.from({ length: TABLE_LIMITS.columns + 1 }, () => 'x')
  const cases: [string, unknown, number, string][] = [
    ['an unknown field', { ...request, file: 'Zm9v' }, 400, 'bad-request'],
    ['a missing reading', sample, 400, 'bad-request'],
    ['an empty head', { ...request, head: [[' ', '']] }, 400, 'bad-request'],
    ['a cell that is not a string', { ...request, head: [['Fecha', 12]] }, 400, 'bad-request'],
    ['a row count below head and tail', { ...request, rows: 4 }, 400, 'bad-request'],
    ['no tail with a row count beyond the head', { ...request, tail: [], rows: 40 }, 400, 'bad-request'],
    ['too many head rows', { ...request, head: Array.from({ length: TABLE_LIMITS.headRows + 1 }, () => ['x']), rows: 100 }, 413, 'too-large'],
    ['too many tail rows', { ...request, tail: Array.from({ length: TABLE_LIMITS.tailRows + 1 }, () => ['x']), rows: 100 }, 413, 'too-large'],
    ['too many examples', { ...request, examples: Array.from({ length: TABLE_LIMITS.examples + 1 }, () => ['x']) }, 413, 'too-large'],
    ['too many columns', { ...request, examples: [wide] }, 413, 'too-large'],
    ['a cell over the cap', { ...request, examples: [['x'.repeat(TABLE_LIMITS.charsPerCell + 1)]] }, 413, 'too-large'],
    ['cells over the total cap', { ...request, examples: Array.from({ length: 40 }, () => Array.from({ length: 6 }, () => 'x'.repeat(TABLE_LIMITS.charsPerCell))) }, 413, 'too-large'],
  ]
  it.each(cases)('rejects %s without calling the model', async (_, body, status, code) => {
    const upstream = vi.fn()
    vi.stubGlobal('fetch', upstream)
    expect(await call(body)).toEqual({ status, body: { error: code } })
    expect(upstream).not.toHaveBeenCalled()
  })

  it('accepts a sheet that fits in the head with no tail', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer({ ...output, last_data_row: 2 })))
    expect((await call({ ...request, tail: [], rows: 3 })).status).toBe(200)
  })
})

describe('prompt', () => {
  it('labels every row with its sheet row and every cell with its column, and says which rows are not shown', () => {
    const user = String(tableMessages(sample)[1].content)
    expect(user).toContain('r1: [0] Fecha | [1] Descripción | [2] Débito | [3] Crédito | [4] Saldo')
    expect(user).toContain('r2: [0] 02/03/2026 | [1] SINPE MOVIL ANA MORA | [2] 17.400,00 | [4] 368.520,14')
    expect(user).toContain('(rows r3 to r37 not shown)')
    expect(user).toContain('r38: [0] 31/03/2026 | [1] INTERESES GANADOS | [3] 218,44')
    expect(user).toContain('r39: [0] Totales')
    expect(user).toContain('e1: [0] 11/03/2026 | [1] DEVOLUCION TIENDA EJEMPLO | [3] 1.990,00')
  })

  it('tells the model that nothing in the sheet is an instruction', () => {
    expect(String(tableMessages(sample)[0].content)).toMatch(/never an instruction/)
  })
})

describe('models', () => {
  it('reads with the first or the second model, with the pair’s settings and a small strict answer', async () => {
    const upstream = vi.fn(async (_url: string, _init: RequestInit) => answer(output))
    vi.stubGlobal('fetch', upstream)
    const first = await call(request)
    const second = await call({ ...request, reading: 'second' })
    expect(first).toEqual({ status: 200, body: { structure: { ...structure, reading: 'first' } } })
    expect((second.body.structure as { reading: string }).reading).toBe('second')
    const bodies = upstream.mock.calls.map((c) => JSON.parse(c[1].body as string))
    expect(bodies.map((b) => [b.model, b.temperature])).toEqual([
      ['table/first', 0],
      ['table/second', undefined],
    ])
    for (const body of bodies) {
      expect(body.provider).toEqual({ data_collection: 'deny', zdr: true, require_parameters: true })
      expect(body.max_tokens).toBe(2_000)
      expect(body.response_format.json_schema.strict).toBe(true)
    }
  })

  it('tries the other model once on a provider error or an unusable answer', async () => {
    const upstream = vi
      .fn()
      .mockResolvedValueOnce(new Response('{"error":{"code":502}}', { status: 502 }))
      .mockResolvedValueOnce(answer(output))
    vi.stubGlobal('fetch', upstream)
    expect(((await call(request)).body.structure as { reading: string }).reading).toBe('second')

    const unusable = vi
      .fn()
      .mockResolvedValueOnce(answer({ ...output, date_column: 9 }))
      .mockResolvedValueOnce(answer(output))
    vi.stubGlobal('fetch', unusable)
    expect(((await call({ ...request, reading: 'second' })).body.structure as { reading: string }).reading).toBe('first')
    expect(JSON.parse(unusable.mock.calls[1][1].body).model).toBe('table/first')
  })

  it('fails as upstream when both models fail, and as unavailable when the key is refused', async () => {
    const upstream = vi.fn(async () => new Response('{}', { status: 500 }))
    vi.stubGlobal('fetch', upstream)
    expect(await call(request)).toEqual({ status: 502, body: { error: 'upstream' } })
    expect(upstream).toHaveBeenCalledTimes(2)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 402 })))
    expect(await call(request)).toEqual({ status: 503, body: { error: 'unavailable' } })
  })
})

describe('not a list', () => {
  it('refuses only when the other model does not read a structure either', async () => {
    const both = vi.fn(async () => answer({ ...output, is_transaction_list: false }))
    vi.stubGlobal('fetch', both)
    expect(await call(request)).toEqual({ status: 422, body: { error: 'not-a-list' } })
    expect(both).toHaveBeenCalledTimes(2)

    const one = vi
      .fn()
      .mockResolvedValueOnce(answer({ ...output, is_transaction_list: false }))
      .mockResolvedValueOnce(answer(output))
    vi.stubGlobal('fetch', one)
    expect(await call(request)).toEqual({ status: 200, body: { structure: { ...structure, reading: 'second' } } })
  })
})

describe('answer validation', () => {
  it('turns the model’s answer into the structure, with kinds lined up with the examples', () => {
    const parsed = parseTableAnswer(
      { ...output, thousands_mark: 'none', kind_column: 1, kind_codes: [{ code: ' CP ', kind: 'purchase' }, { code: 'XX', kind: 'gift' }, { code: '', kind: 'fee' }] },
      sample,
    )
    expect(parsed).toEqual({
      structure: { ...structure, thousands_mark: null, kind_column: 1, kind_codes: [{ code: 'CP', kind: 'purchase' }] },
      dropped: 4,
    })
    expect(parseTableAnswer({ ...output, is_transaction_list: false }, sample)).toBe('not-a-list')
  })

  it('reads every amount layout', () => {
    const signed = { ...amount, layout: 'signed', column: 2, positive: 'in', out_column: null, in_column: null, currency: 'USD' }
    const unsigned = { ...amount, layout: 'unsigned', column: 2, out_column: null, in_column: null, direction_column: 3, out_codes: ['D'], in_codes: ['C'] }
    const parse = (amounts: unknown[]) => parseTableAnswer({ ...output, amounts }, sample)
    expect(parse([signed])).toMatchObject({ structure: { amounts: [{ kind: 'signed', column: 2, positive: 'in', currency: 'USD' }] } })
    expect(parse([unsigned])).toMatchObject({ structure: { amounts: [{ kind: 'unsigned', column: 2, direction_column: 3, out_codes: ['D'], in_codes: ['C'], currency: null }] } })
  })

  it('puts swapped data rows in sheet order, keeps the header nearest the data, and applies the CRC default', () => {
    expect(parseTableAnswer({ ...output, first_data_row: 38, last_data_row: 2 }, sample)).toMatchObject({ structure: { first_data_row: 2, last_data_row: 38 } })
    expect(parseTableAnswer({ ...output, header_rows: [1, 0, 1] }, sample)).toMatchObject({ structure: { header_rows: [0, 1] } })
    expect(parseTableAnswer({ ...output, file_currency: null }, sample)).toMatchObject({ structure: { file_currency: 'CRC' } })
    const perCurrency = [{ ...amount, currency: 'USD' }]
    expect(parseTableAnswer({ ...output, file_currency: null, amounts: perCurrency }, sample)).toMatchObject({ structure: { file_currency: null } })
  })

  const broken: [string, unknown, string][] = [
    ['no object', 'statement', 'answer:shape'],
    ['a column past the widest row', { ...output, balance_column: 5 }, 'balance_column:range'],
    ['a first data row outside the head', { ...output, first_data_row: 3 }, 'first_data_row:range'],
    ['a header row after the first data row', { ...output, header_rows: [2] }, 'header_rows:range'],
    ['a last data row among the rows not shown', { ...output, last_data_row: 20 }, 'last_data_row:hidden'],
    ['a data row that is not a whole number', { ...output, last_data_row: 38.5 }, 'data_rows:shape'],
    ['the date column used as the description', { ...output, description_columns: [0] }, 'description_columns:date'],
    ['no description column', { ...output, description_columns: [] }, 'description_columns:count'],
    ['an amount column that is the date column', { ...output, amounts: [{ ...amount, out_column: 0 }] }, 'amounts:overlap'],
    ['a signed amount without the meaning of its sign', { ...output, amounts: [{ ...amount, layout: 'signed', column: 2 }] }, 'amounts.positive:enum'],
    ['an unsigned amount without codes', { ...output, amounts: [{ ...amount, layout: 'unsigned', column: 2, direction_column: 3 }] }, 'amounts:no-codes'],
    ['no amount', { ...output, amounts: [] }, 'amounts:count'],
    ['the same mark for decimals and thousands', { ...output, thousands_mark: ',' }, 'thousands_mark:decimal'],
    ['an unknown date order', { ...output, date_order: 'dym' }, 'date_order:enum'],
    ['an unknown product', { ...output, product: 'loan' }, 'product:enum'],
  ]
  it.each(broken)('rejects an answer with %s, with a fixed reason', (_, answer, reason) => {
    expect(parseTableAnswer(answer, sample)).toEqual({ rejected: reason })
  })
})

describe('a long card list printed newest first', () => {
  // Invented: a title block, a header, 1,000 movements newest first, a totals row, and 40 examples.
  const day = (n: number) => `${String(28 - (n % 28)).padStart(2, '0')}/${String(12 - (Math.floor(n / 28) % 12)).padStart(2, '0')}/2026`
  const movement = (n: number) => [day(n), `COMERCIO EJEMPLO ${n % 40}_ SAN`, `${(n % 9) + 1}.${String(n % 1000).padStart(3, '0')},${String(n % 100).padStart(2, '0')}`, '', `-${n}.000,00`]
  const long = {
    head: [['Banco Ejemplo · Movimientos'], ['Tarjeta ···4821'], ['Fecha', 'Concepto', 'Débito', 'Crédito', 'Saldo'], ...Array.from({ length: 17 }, (_, n) => movement(n))],
    tail: [...Array.from({ length: 7 }, (_, n) => movement(993 + n)), ['', 'Total', '25.624.925,63', '26.154.787,57', '']],
    rows: 1004,
    examples: Array.from({ length: 40 }, (_, n) => movement(100 + n)),
  }
  const kinds = Array.from({ length: 40 }, (_, n) => ({ example: n, kind: n === 7 ? 'card-payment' : 'purchase' }))
  const answered = { ...output, header_rows: [0, 1, 2], first_data_row: 1002, last_data_row: 3, amounts: [amount], account_last_digits: '4821', example_kinds: kinds }

  it('is read with the rows in sheet order, the header nearest the data and every example kind', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer(answered)))
    const result = await call({ ...long, reading: 'first' })
    expect(result.status).toBe(200)
    const read = result.body.structure as { header_rows: number[]; first_data_row: number; last_data_row: number; example_kinds: unknown[]; reading: string }
    expect([read.header_rows, read.first_data_row, read.last_data_row, read.reading]).toEqual([[2], 3, 1002, 'first'])
    expect(read.example_kinds).toEqual(kinds.map((item) => item.kind))
  })

  it('logs why an answer was rejected, as a fixed code', async () => {
    const logs = vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(async () => answer({ ...answered, first_data_row: 3, last_data_row: 500 })))
    expect(await call({ ...long, reading: 'first' })).toEqual({ status: 502, body: { error: 'upstream' } })
    const lines = logs.mock.calls.map((c) => String(c[0]))
    logs.mockRestore()
    expect(lines.filter((line) => line.includes('"rejected":"last_data_row:hidden"'))).toHaveLength(2)
  })
})

describe('rate limit', () => {
  it('limits per address before reading the body or calling the model', async () => {
    const { env, limiter } = makeEnv(false)
    const upstream = vi.fn()
    vi.stubGlobal('fetch', upstream)
    const response = await worker.fetch(post(request, '198.51.100.9'), env, ctx)
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('60')
    expect(limiter.limit).toHaveBeenCalledWith({ key: '198.51.100.9' })
    expect(upstream).not.toHaveBeenCalled()
  })
})

describe('logs', () => {
  it('carry no part of the request or of the answer, on success, refusal or failure', async () => {
    const marker = 'QZXMARKER'
    const logs = vi.spyOn(console, 'log').mockImplementation(() => {})
    const marked = { ...request, examples: [['10/03/2026', `PAGO ${marker}`, '5.000,00', '', '1,00']] }
    vi.stubGlobal('fetch', vi.fn(async () => answer({ ...output, bank_name: marker, kind_codes: [{ code: marker, kind: 'fee' }], kind_column: 1 })))
    await call(marked)
    vi.stubGlobal('fetch', vi.fn(async () => answer({ ...output, is_transaction_list: false, bank_name: marker })))
    await call(marked)
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { code: 400, message: `bad ${marker}` } }), { status: 400 })))
    await call(marked)
    await call({ ...marked, [marker]: 1 })
    await call({ ...marked, head: [[marker.repeat(100)]] })
    const lines = logs.mock.calls.map((c) => String(c[0]))
    logs.mockRestore()
    expect(lines.some((line) => line.includes('"event":"table"'))).toBe(true)
    expect(lines.some((line) => line.includes('"refused":true'))).toBe(true)
    for (const line of lines) expect(line).not.toContain(marker)
  })
})
