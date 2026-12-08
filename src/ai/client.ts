import type { MerchantInfo, Narrative } from '../insights/types'
import { MAX_MERCHANTS_PER_REQUEST } from './types'
import type { ApiError, Digest, EnrichResponse, MerchantQuery, NarrateResponse, Tone } from './types'

const CONCURRENCY = 4

/** Every failure of the AI layer. `code` is the Worker's `ApiError`, or `network` when no answer came back. */
export class AiError extends Error {
  readonly code: ApiError['error'] | 'network'

  constructor(code: ApiError['error'] | 'network') {
    super(`AI request failed: ${code}`)
    this.name = 'AiError'
    this.code = code
  }
}

/**
 * Classifies merchants in chunks, four requests at a time. Merchants the
 * Worker could not classify are simply absent; the caller falls back to the
 * local dictionary for them. Rejects only when every chunk failed.
 */
export async function enrichMerchants(
  queries: MerchantQuery[],
  onProgress?: (done: number, total: number) => void,
): Promise<MerchantInfo[]> {
  const chunks: MerchantQuery[][] = []
  for (let i = 0; i < queries.length; i += MAX_MERCHANTS_PER_REQUEST) {
    chunks.push(queries.slice(i, i + MAX_MERCHANTS_PER_REQUEST))
  }
  const total = queries.length
  const results: MerchantInfo[] = []
  let done = 0
  let failures = 0
  let lastError: AiError | null = null
  let next = 0
  onProgress?.(0, total)

  const lane = async () => {
    while (next < chunks.length) {
      const chunk = chunks[next++]
      try {
        const { merchants } = await post<EnrichResponse>('/api/enrich', { merchants: chunk })
        results.push(...merchants)
      } catch (error) {
        failures++
        lastError = error instanceof AiError ? error : new AiError('network')
      }
      done += chunk.length
      onProgress?.(done, total)
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, chunks.length) }, lane))

  if (chunks.length > 0 && failures === chunks.length) throw lastError ?? new AiError('network')
  return results
}

export async function narrate(digest: Digest, tone: Tone): Promise<Narrative> {
  const { narrative } = await post<NarrateResponse>('/api/narrate', { digest, tone })
  return narrative
}

async function post<T>(path: string, body: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new AiError('network')
  }
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as Partial<ApiError> | null
    throw new AiError(payload?.error ?? (response.status === 429 ? 'rate-limited' : 'unavailable'))
  }
  try {
    return (await response.json()) as T
  } catch {
    throw new AiError('upstream')
  }
}
