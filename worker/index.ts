import type { MerchantInfo, Narrative } from '../src/insights/types.ts'
import type { ApiError, EnrichResponse, MerchantQuery, NarrateResponse } from '../src/ai/types.ts'
import type { Extraction, ExtractRequest } from '../src/ai/extract-contract.ts'
import { ENRICH_SCHEMA, enrichMaxTokens, enrichMessages, parseEnrichOutput } from './enrich.ts'
import { buildDigestView } from './digest-view.ts'
import {
  emptyWithTotals,
  EXTRACT_BODY_BYTES,
  EXTRACT_MAX_TOKENS,
  extractMessages,
  ExtractRefused,
  extractSchema,
  ExtractTooLarge,
  parseExtractAnswer,
  parseExtractRequest,
} from './extract.ts'
import type { ExtractShape } from './extract.ts'
import type { TableRequest, TableStructure } from '../src/ai/table-contract.ts'
import { handleFx } from './fx.ts'
import { NARRATE_MAX_TOKENS, NARRATE_SCHEMA, narrateMessages, parseNarrateOutput } from './narrate.ts'
import { complete, TruncatedError, UpstreamError } from './openrouter.ts'
import type { CompletionRequest, ModelChoice } from './openrouter.ts'
import { parseTableAnswer, parseTableRequest, TABLE_BODY_BYTES, TABLE_MAX_TOKENS, TABLE_SCHEMA, tableMessages, TableRefused } from './table.ts'
import { BadRequest, isRecord, LIMITS, parseEnrichRequest, parseNarrateRequest, readJson } from './validate.ts'

const ENRICH_TIMEOUT_MS = 45_000
// Measured at about 3 s for the labels; a call still running after this is stuck, so the fallback model gets its turn.
const NARRATE_TIMEOUT_MS = 20_000

// The slowest file took 105 s for both readings together with the current pair (up to 144 s for one reading with an earlier model); anything past this is stuck.
const EXTRACT_TIMEOUT_MS = 180_000

// A structure is a few hundred tokens; a call still running after this is stuck, so the other model gets its turn.
const TABLE_TIMEOUT_MS = 30_000

type Route = 'enrich' | 'narrate' | 'extract' | 'table'
type ModelKey = 'enrich' | 'narrate' | 'extractText' | 'extractImages' | 'table'

class Unavailable extends Error {}
class RateLimited extends Error {}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
    const started = Date.now()
    try {
      return await handleApi(request, env, ctx, url)
    } catch (error) {
      const [status, code] = classify(error)
      log({ event: 'api-error', path: url.pathname, status, code, ms: Date.now() - started, message: errorMessage(error) })
      const headers: Record<string, string> = status === 429 ? { 'retry-after': '60' } : {}
      if (status === 405) headers.allow = 'POST'
      return json({ error: code } satisfies ApiError, status, headers)
    }
  },
} satisfies ExportedHandler<Env>

async function handleApi(request: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  if (url.pathname === '/api/fx') return handleFx(request, env, ctx, url)
  const routes: Record<string, Route> = { '/api/enrich': 'enrich', '/api/narrate': 'narrate', '/api/extract': 'extract', '/api/table': 'table' }
  const route: Route | null = routes[url.pathname] ?? null
  if (!route) throw new HttpError(404)
  if (request.method !== 'POST') throw new HttpError(405)
  if (!isAllowedOrigin(request.headers.get('origin'), url.origin, env.ALLOWED_ORIGINS)) throw new HttpError(403)

  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown'
  const limiter = { enrich: env.ENRICH_LIMITER, narrate: env.NARRATE_LIMITER, extract: env.EXTRACT_LIMITER, table: env.TABLE_LIMITER }[route]
  if (!(await limiter.limit({ key: ip })).success) throw new RateLimited('rate limited')

  if (!env.OPENROUTER_API_KEY) throw new Unavailable('OPENROUTER_API_KEY is not set')

  if (route === 'table') {
    const request_ = parseTableRequest(await readJson(request, TABLE_BODY_BYTES))
    const structure = await readTable(request_, modelConfig(env.AI_MODELS, 'table'), env.OPENROUTER_API_KEY)
    return json({ structure })
  }
  if (route === 'extract') {
    const request_ = parseExtractRequest(await readJson(request, EXTRACT_BODY_BYTES.images))
    const extraction = await extract(request_, modelConfig(env.AI_MODELS, request_.kind === 'text' ? 'extractText' : 'extractImages'), env.OPENROUTER_API_KEY)
    return json({ extraction })
  }
  if (route === 'enrich') {
    const { merchants } = parseEnrichRequest(await readJson(request, LIMITS.enrichBodyBytes))
    const result = await enrich(merchants, modelConfig(env.AI_MODELS, 'enrich'), env.OPENROUTER_API_KEY)
    return json({ merchants: result } satisfies EnrichResponse)
  }
  const { digest } = parseNarrateRequest(await readJson(request, LIMITS.narrateBodyBytes))
  const view = buildDigestView(digest)
  const narrative = await generate(
    env.OPENROUTER_API_KEY,
    'narrate',
    modelConfig(env.AI_MODELS, 'narrate'),
    (choice) => ({
      choice,
      messages: narrateMessages(digest, view),
      schemaName: 'narrative',
      schema: NARRATE_SCHEMA,
      maxTokens: NARRATE_MAX_TOKENS,
      timeoutMs: NARRATE_TIMEOUT_MS,
    }),
    (output) => {
      const narrative = parseNarrateOutput(output, digest, view)
      if (narrative) logDropped(output, narrative)
      return narrative
    },
  )
  return json({ narrative } satisfies NarrateResponse)
}

/**
 * Classifies the merchants with the model. Nothing is read from or written to
 * storage: a merchant asked again is classified again, so no request leaves a
 * trace behind.
 */
async function enrich(merchants: MerchantQuery[], choices: ModelChoice[], apiKey: string): Promise<MerchantInfo[]> {
  const asked = new Set(merchants.map((m) => m.key))
  return generate(
    apiKey,
    'enrich',
    choices,
    (choice) => ({
      choice,
      messages: enrichMessages(merchants),
      schemaName: 'merchants',
      schema: ENRICH_SCHEMA,
      maxTokens: enrichMaxTokens(merchants.length),
      timeoutMs: ENRICH_TIMEOUT_MS,
    }),
    // An empty answer is a failure worth the fallback; a partial one is kept.
    (output) => {
      const parsed = parseEnrichOutput(output, asked)
      return parsed && parsed.length > 0 ? parsed : null
    },
  )
}

/**
 * Reads one statement file. `reading` picks the model of the pair; on a
 * provider error or an unusable answer the other one is tried once. An answer
 * cut at the output limit is asked again in the compact shape on the same
 * model; if that is cut too, the file is too long to read in one go.
 */
async function extract(request: ExtractRequest, pair: ModelChoice[], apiKey: string): Promise<Extraction> {
  const order = request.reading === 'first' ? [0, 1] : [1, 0]
  const tries = order.filter((index) => index < pair.length)
  let lastStatus: number | null = null
  for (const index of tries) {
    const choice = pair[index]
    for (const shape of ['verbose', 'compact'] as ExtractShape[]) {
      const started = Date.now()
      try {
        const result = await complete(apiKey, {
          choice,
          messages: extractMessages(request, shape),
          schemaName: 'statements',
          schema: extractSchema(shape),
          maxTokens: EXTRACT_MAX_TOKENS,
          timeoutMs: EXTRACT_TIMEOUT_MS,
        })
        const answer = parseExtractAnswer(result.output, shape)
        const written = isRecord(result.output) && Array.isArray(result.output.statements) ? result.output.statements.length : 0
        log({
          event: 'completion',
          route: 'extract',
          model: result.model,
          provider: result.provider,
          shape,
          ok: answer !== null && answer.statements.length > 0,
          ms: Date.now() - started,
          promptTokens: result.promptTokens,
          completionTokens: result.completionTokens,
          cost: result.cost,
        })
        if (answer && answer.statements.length > 0) {
          const extraction: Extraction = { ...answer, reading: index === 0 ? 'first' : 'second', compact: shape === 'compact' }
          log({
            event: 'extract',
            kind: request.kind,
            pages: request.kind === 'text' ? request.pages.length : request.images.length,
            asked: request.reading,
            reading: extraction.reading,
            compact: extraction.compact,
            statements: extraction.statements.length,
            rows: extraction.statements.reduce((sum, statement) => sum + statement.rows.length, 0),
            dropped: extraction.dropped,
            emptyWithTotals: emptyWithTotals(extraction.statements),
          })
          return extraction
        }
        if (answer && written === 0) throw new ExtractRefused('not-a-statement')
        throw new UpstreamError('answer is not a usable statement')
      } catch (error) {
        if (error instanceof TruncatedError) {
          log({ event: 'completion', route: 'extract', model: choice.model, shape, ok: false, ms: Date.now() - started, message: error.message })
          if (shape === 'verbose') continue
          throw new ExtractRefused('too-long')
        }
        if (!(error instanceof UpstreamError)) throw error
        lastStatus = error.status
        log({ event: 'completion', route: 'extract', model: choice.model, shape, ok: false, ms: Date.now() - started, message: error.message })
        break
      }
    }
  }
  if (lastStatus === 401 || lastStatus === 402 || lastStatus === 403) throw new Unavailable(`OpenRouter ${lastStatus}`)
  throw new UpstreamError('every model failed')
}

/**
 * Reads the structure of a list from its sample. `reading` picks the model of
 * the pair; on a provider error, an unusable answer or a refusal the other one
 * is tried once. A file is refused as not a list only when no model read a
 * structure and at least one said so: a list wrongly refused is a lost file.
 */
async function readTable(request: TableRequest, pair: ModelChoice[], apiKey: string): Promise<TableStructure> {
  const order = request.reading === 'first' ? [0, 1] : [1, 0]
  let refused = false
  let lastStatus: number | null = null
  for (const index of order.filter((i) => i < pair.length)) {
    const choice = pair[index]
    const started = Date.now()
    try {
      const result = await complete(apiKey, {
        choice,
        messages: tableMessages(request),
        schemaName: 'table',
        schema: TABLE_SCHEMA,
        maxTokens: TABLE_MAX_TOKENS,
        timeoutMs: TABLE_TIMEOUT_MS,
      })
      const answer = parseTableAnswer(result.output, request)
      log({
        event: 'completion',
        route: 'table',
        model: result.model,
        provider: result.provider,
        ok: answer !== 'not-a-list' && 'structure' in answer,
        refused: answer === 'not-a-list',
        // A fixed field-and-rule code, never a value from the answer.
        rejected: answer !== 'not-a-list' && 'rejected' in answer ? answer.rejected : undefined,
        ms: Date.now() - started,
        promptTokens: result.promptTokens,
        completionTokens: result.completionTokens,
        cost: result.cost,
      })
      lastStatus = null
      if (answer === 'not-a-list') {
        refused = true
        continue
      }
      if ('structure' in answer) {
        const structure: TableStructure = { ...answer.structure, reading: index === 0 ? 'first' : 'second' }
        log({
          event: 'table',
          asked: request.reading,
          reading: structure.reading,
          head: request.head.length,
          tail: request.tail.length,
          examples: request.examples.length,
          exampleKinds: structure.example_kinds.filter((kind) => kind !== null).length,
          dropped: answer.dropped,
        })
        return structure
      }
    } catch (error) {
      if (!(error instanceof UpstreamError)) throw error
      lastStatus = error.status
      log({ event: 'completion', route: 'table', model: choice.model, ok: false, ms: Date.now() - started, message: error.message })
    }
  }
  if (refused) throw new TableRefused()
  if (lastStatus === 401 || lastStatus === 402 || lastStatus === 403) throw new Unavailable(`OpenRouter ${lastStatus}`)
  throw new UpstreamError('every model failed')
}

/** Tries each configured model in order until one returns output that parses. */
async function generate<T>(
  apiKey: string,
  route: Route,
  choices: ModelChoice[],
  request: (choice: ModelChoice) => CompletionRequest,
  parse: (output: unknown) => T | null,
): Promise<T> {
  let lastStatus: number | null = null
  for (const choice of choices) {
    const started = Date.now()
    try {
      const result = await complete(apiKey, request(choice))
      const parsed = parse(result.output)
      log({
        event: 'completion',
        route,
        model: result.model,
        provider: result.provider,
        ok: parsed !== null,
        ms: Date.now() - started,
        promptTokens: result.promptTokens,
        completionTokens: result.completionTokens,
        cost: result.cost,
      })
      if (parsed !== null) return parsed
      lastStatus = null
    } catch (error) {
      if (!(error instanceof UpstreamError)) throw error
      lastStatus = error.status
      log({ event: 'completion', route, model: choice.model, ok: false, ms: Date.now() - started, message: error.message })
    }
  }
  // A rejected key or exhausted credit will not heal on retry.
  if (lastStatus === 401 || lastStatus === 402 || lastStatus === 403) throw new Unavailable(`OpenRouter ${lastStatus}`)
  throw new UpstreamError('every model failed')
}

const EFFORTS: ReadonlySet<string> = new Set(['none', 'minimal', 'low'])

/** The models configured for one use, checked; a missing or malformed entry makes the route unavailable. */
function modelConfig(value: unknown, route: ModelKey): ModelChoice[] {
  const entries = isRecord(value) ? value[route] : null
  if (!Array.isArray(entries) || entries.length === 0) throw new Unavailable(`AI_MODELS.${route} is missing`)
  return entries.map((entry) => {
    if (!isRecord(entry) || typeof entry.model !== 'string' || typeof entry.effort !== 'string' || !EFFORTS.has(entry.effort)) {
      throw new Unavailable(`AI_MODELS.${route} is malformed`)
    }
    const { temperature, seed } = entry
    if (temperature !== undefined && (typeof temperature !== 'number' || !(temperature >= 0 && temperature <= 2))) {
      throw new Unavailable(`AI_MODELS.${route} has a bad temperature`)
    }
    if (seed !== undefined && !Number.isSafeInteger(seed)) throw new Unavailable(`AI_MODELS.${route} has a bad seed`)
    const choice: ModelChoice = { model: entry.model, effort: entry.effort as ModelChoice['effort'] }
    if (temperature !== undefined) choice.temperature = temperature as number
    if (seed !== undefined) choice.seed = seed as number
    return choice
  })
}

/** Browsers send `Origin` on every POST; anything else is a script we did not invite. */
function isAllowedOrigin(origin: string | null, self: string, extra: string): boolean {
  if (!origin) return false
  if (origin === self) return true
  return extra.split(',').some((allowed) => allowed.trim() === origin)
}

class HttpError extends Error {
  readonly status: 403 | 404 | 405

  constructor(status: 403 | 404 | 405) {
    super(`HTTP ${status}`)
    this.status = status
  }
}

function classify(error: unknown): [number, ApiError['error']] {
  if (error instanceof HttpError) return [error.status, 'bad-request']
  if (error instanceof BadRequest) return [400, 'bad-request']
  if (error instanceof RateLimited) return [429, 'rate-limited']
  if (error instanceof ExtractTooLarge) return [413, error.code]
  if (error instanceof ExtractRefused) return [422, error.code]
  if (error instanceof TableRefused) return [422, error.code]
  if (error instanceof UpstreamError) return [502, 'upstream']
  return [503, 'unavailable']
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...headers,
    },
  })
}

/** How many observations and eras the checks dropped: numbers only, so a short narrative can be told apart from a strict check. */
function logDropped(output: unknown, narrative: Narrative): void {
  const written = (key: 'observations' | 'eras') => (isRecord(output) && Array.isArray(output[key]) ? output[key].length : 0)
  const observations = written('observations') - narrative.observations.length
  const eras = written('eras') - Object.keys(narrative.eras).length
  if (observations > 0 || eras > 0) log({ event: 'narrate-dropped', observations, eras })
}

/** Our own errors carry fixed text; anything else logs only its class name, never a message that might quote data. */
function errorMessage(error: unknown): string {
  const ours =
    error instanceof BadRequest ||
    error instanceof UpstreamError ||
    error instanceof Unavailable ||
    error instanceof RateLimited ||
    error instanceof HttpError ||
    error instanceof ExtractTooLarge ||
    error instanceof ExtractRefused ||
    error instanceof TableRefused
  return ours ? error.message : error instanceof Error ? error.name : 'unknown'
}

function log(fields: Record<string, unknown>): void {
  console.log(JSON.stringify(fields))
}
