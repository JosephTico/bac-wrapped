import { EXTRACT_LIMITS } from './extract-contract'
import type { ExtractInput, ExtractReading, Extraction } from './extract-contract'
import type { ApiError } from './types'

export { EXTRACT_IMAGE_MIMES, EXTRACT_KINDS, EXTRACT_LIMITS } from './extract-contract'
export type {
  ExtractedBalance,
  ExtractedKind,
  ExtractedRow,
  ExtractedStatement,
  ExtractedStatementKind,
  ExtractImageMime,
  ExtractInput,
  ExtractReading,
  Extraction,
} from './extract-contract'

export interface ExtractOptions {
  reading?: ExtractReading
  signal?: AbortSignal
}

/** What the page can word when a file cannot be read with AI. */
export type ExtractFailure = 'too-large' | 'too-many-pages' | 'rate-limited' | 'unavailable' | 'too-long' | 'not-a-statement'

export class ExtractError extends Error {
  readonly code: ExtractFailure

  constructor(code: ExtractFailure) {
    super(`Statement could not be read with AI: ${code}`)
    this.name = 'ExtractError'
    this.code = code
  }
}

const SERVER_CODES: Partial<Record<ApiError['error'], ExtractFailure>> = {
  'too-large': 'too-large',
  'too-many-pages': 'too-many-pages',
  'rate-limited': 'rate-limited',
  'too-long': 'too-long',
  'not-a-statement': 'not-a-statement',
}

/**
 * Reads one statement file with AI through `/api/extract`. Refuses before
 * sending when the input is over a limit. No retries: the caller decides about
 * the second reading. An abort rethrows the signal's own error.
 */
export async function extractStatements(input: ExtractInput, options: ExtractOptions = {}): Promise<Extraction> {
  checkLimits(input)
  const body = JSON.stringify({ ...input, reading: options.reading ?? 'first' })
  let response: Response
  try {
    response = await fetch('/api/extract', { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: options.signal })
  } catch (error) {
    if (options.signal?.aborted) throw options.signal.reason ?? error
    throw new ExtractError('unavailable')
  }
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as Partial<ApiError> | null
    const code = payload?.error ? SERVER_CODES[payload.error] : response.status === 429 ? 'rate-limited' : undefined
    throw new ExtractError(code ?? 'unavailable')
  }
  try {
    return ((await response.json()) as { extraction: Extraction }).extraction
  } catch (error) {
    if (options.signal?.aborted) throw options.signal.reason ?? error
    throw new ExtractError('unavailable')
  }
}

function checkLimits(input: ExtractInput): void {
  const L = EXTRACT_LIMITS
  if (input.kind === 'text') {
    if (input.pages.length > L.pages) throw new ExtractError('too-many-pages')
    let chars = 0
    for (const page of input.pages) {
      if (page.length > L.charsPerPage) throw new ExtractError('too-large')
      chars += page.length
    }
    if (chars > L.chars) throw new ExtractError('too-large')
    return
  }
  if (input.images.length > L.images) throw new ExtractError('too-many-pages')
  let bytes = 0
  for (const image of input.images) {
    const size = Math.floor((image.data.length * 3) / 4)
    if (size > L.bytesPerImage) throw new ExtractError('too-large')
    bytes += size
  }
  if (bytes > L.imageBytes) throw new ExtractError('too-large')
}
