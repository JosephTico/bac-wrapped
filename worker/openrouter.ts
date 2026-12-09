/**
 * OpenRouter chat completions with strict JSON-schema output. Runs in the
 * Worker and, unchanged, in Node for the model research scripts.
 */

/**
 * A part of a user message: text, or an image as a data URL. There is no file
 * part on purpose: a file makes OpenRouter run a parsing plugin, and plugins
 * are outside zero-data-retention routing.
 */
export type ContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }

export interface ChatMessage {
  role: 'system' | 'user'
  content: string | ContentPart[]
}

export type JsonSchema = Record<string, unknown>

export type ReasoningEffort = 'none' | 'minimal' | 'low'

/** One configured model: the id and the lowest reasoning effort it accepts. */
/**
 * One configured model: the id, the lowest reasoning effort it accepts, and the
 * sampling settings it accepts. `temperature` and `seed` are sent only when set,
 * because `require_parameters` routes away from an endpoint that lacks them.
 */
export interface ModelChoice {
  model: string
  effort: ReasoningEffort
  temperature?: number
  seed?: number
}

export interface CompletionRequest {
  choice: ModelChoice
  messages: ChatMessage[]
  schemaName: string
  schema: JsonSchema
  maxTokens: number
  timeoutMs: number
}

export interface CompletionResult {
  /** Parsed JSON content; the caller validates its shape. */
  output: unknown
  model: string
  provider: string | null
  promptTokens: number
  completionTokens: number
  /** US dollars, as OpenRouter reports it. */
  cost: number | null
}

export class UpstreamError extends Error {
  readonly status: number | null

  constructor(message: string, status: number | null = null) {
    super(message)
    this.name = 'UpstreamError'
    this.status = status
  }
}

/** The provider stopped at the output limit: the answer is cut and is not retried as a provider error. */
export class TruncatedError extends UpstreamError {
  constructor() {
    super('stopped at the output limit (finish_reason length)')
    this.name = 'TruncatedError'
  }
}

export const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions'

export function completionBody(request: CompletionRequest): Record<string, unknown> {
  return {
    model: request.choice.model,
    messages: request.messages,
    response_format: {
      type: 'json_schema',
      json_schema: { name: request.schemaName, strict: true, schema: request.schema },
    },
    // Statement data only goes to endpoints that neither retain nor train on it.
    provider: { data_collection: 'deny', zdr: true, require_parameters: true },
    reasoning: { effort: request.choice.effort, exclude: true },
    ...(request.choice.temperature === undefined ? {} : { temperature: request.choice.temperature }),
    ...(request.choice.seed === undefined ? {} : { seed: request.choice.seed }),
    max_tokens: request.maxTokens,
    usage: { include: true },
  }
}

export async function complete(apiKey: string, request: CompletionRequest): Promise<CompletionResult> {
  let response: Response
  try {
    response = await fetch(OPENROUTER_URL, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
        'x-title': 'BAC Wrapped',
      },
      body: JSON.stringify(completionBody(request)),
      signal: AbortSignal.timeout(request.timeoutMs),
    })
  } catch (error) {
    throw new UpstreamError(`fetch failed: ${error instanceof Error ? error.name : 'unknown'}`)
  }
  const text = await response.text()
  let payload: CompletionPayload | null = null
  try {
    payload = JSON.parse(text) as CompletionPayload
  } catch {
    payload = null
  }
  if (!response.ok) throw new UpstreamError(`HTTP ${response.status} (code ${token(payload?.error?.code)})`, response.status)
  if (!payload) throw new UpstreamError('response is not JSON', response.status)
  // OpenRouter can answer 200 with an error object when the provider fails mid-request.
  if (payload.error) throw new UpstreamError(`provider error (code ${token(payload.error.code)})`)
  const choice = payload.choices?.[0]
  if (choice?.finish_reason === 'length') throw new TruncatedError()
  const content = choice?.message?.content
  if (typeof content !== 'string' || !content.trim()) {
    throw new UpstreamError(`empty content (finish_reason ${token(choice?.finish_reason)})`)
  }
  let output: unknown
  try {
    output = JSON.parse(stripFence(content))
  } catch {
    throw new UpstreamError(`content is not JSON (finish_reason ${token(choice?.finish_reason)})`)
  }
  return {
    output,
    model: payload.model ?? request.choice.model,
    provider: payload.provider ?? null,
    promptTokens: payload.usage?.prompt_tokens ?? 0,
    completionTokens: payload.usage?.completion_tokens ?? 0,
    cost: typeof payload.usage?.cost === 'number' ? payload.usage.cost : null,
  }
}

/**
 * An error code or finish reason as it may be logged: a short identifier, or
 * `other`. Error messages never carry free text from upstream, which can quote
 * the prompt and with it merchant names or SINPE notes.
 */
function token(value: unknown): string {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value : ''
  return /^[A-Za-z0-9_.-]{1,40}$/.test(text) ? text : 'other'
}

/** A few providers wrap structured output in a Markdown fence despite the schema. */
function stripFence(content: string): string {
  const match = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/.exec(content)
  return match ? match[1] : content
}

interface CompletionPayload {
  model?: string
  provider?: string
  error?: { code?: unknown; message?: unknown }
  choices?: { finish_reason?: unknown; message?: { content?: unknown } }[]
  usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: unknown }
}
