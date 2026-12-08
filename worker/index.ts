import type { MerchantInfo, Narrative } from '../src/insights/types.ts'
import type { ApiError, EnrichResponse, MerchantQuery, NarrateResponse } from '../src/ai/types.ts'
import { ENRICH_SCHEMA, enrichMaxTokens, enrichMessages, parseEnrichOutput } from './enrich.ts'
import { buildDigestView } from './digest-view.ts'
import { handleFx } from './fx.ts'
import { NARRATE_MAX_TOKENS, NARRATE_SCHEMA, narrateMessages, parseNarrateOutput } from './narrate.ts'
import { complete, UpstreamError } from './openrouter.ts'
import type { CompletionRequest, ModelChoice } from './openrouter.ts'
import { BadRequest, isRecord, LIMITS, parseEnrichRequest, parseNarrateRequest, readJson } from './validate.ts'

const ENRICH_TIMEOUT_MS = 45_000
// Measured at about 3 s for the labels; a call still running after this is stuck, so the fallback model gets its turn.
const NARRATE_TIMEOUT_MS = 20_000

type Route = 'enrich' | 'narrate'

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
  const route: Route | null = url.pathname === '/api/enrich' ? 'enrich' : url.pathname === '/api/narrate' ? 'narrate' : null
  if (!route) throw new HttpError(404)
  if (request.method !== 'POST') throw new HttpError(405)
  if (!isAllowedOrigin(request.headers.get('origin'), url.origin, env.ALLOWED_ORIGINS)) throw new HttpError(403)

  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown'
  const limiter = route === 'enrich' ? env.ENRICH_LIMITER : env.NARRATE_LIMITER
  if (!(await limiter.limit({ key: ip })).success) throw new RateLimited('rate limited')

  if (!env.OPENROUTER_API_KEY) throw new Unavailable('OPENROUTER_API_KEY is not set')
  const models = modelConfig(env.AI_MODELS)

  if (route === 'enrich') {
    const { merchants } = parseEnrichRequest(await readJson(request, LIMITS.enrichBodyBytes))
    const result = await enrich(merchants, models.enrich, env.OPENROUTER_API_KEY)
    return json({ merchants: result } satisfies EnrichResponse)
  }
  const { digest } = parseNarrateRequest(await readJson(request, LIMITS.narrateBodyBytes))
  const view = buildDigestView(digest)
  const narrative = await generate(
    env.OPENROUTER_API_KEY,
    'narrate',
    models.narrate,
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

function modelConfig(value: unknown): Record<Route, ModelChoice[]> {
  const list = (route: Route): ModelChoice[] => {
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
  return { enrich: list('enrich'), narrate: list('narrate') }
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
  const ours = error instanceof BadRequest || error instanceof UpstreamError || error instanceof Unavailable || error instanceof RateLimited || error instanceof HttpError
  return ours ? error.message : error instanceof Error ? error.name : 'unknown'
}

function log(fields: Record<string, unknown>): void {
  console.log(JSON.stringify(fields))
}
