/**
 * The statement-to-Wrapped pipeline. Loaded with a dynamic `import()` so
 * pdf.js and the insights engine stay out of the first paint.
 */

import { enrichMerchants, narrate } from '../ai/client'
import type { Tone } from '../ai/types'
import { StatementError, type ParsedStatement } from '../domain/types'
import { buildDigest, buildWrapped, listUnknownMerchants, sanitizeNarrative } from '../insights'
import type { MerchantInfo, WrappedData } from '../insights/types'
import { mergeStatements, parseStatement } from '../parser'
import type { PipelineEvent } from './pipeline-state'

/** Files parsed at once; each holds a pdf.js document in memory. */
const CONCURRENCY = 3

export interface PipelineOptions {
  /** Send merchant names and an anonymous digest to the AI layer. */
  ai: boolean
  tone: Tone
}

/** Resolves to null when no file could be read. AI failures fall back to the local result. */
export async function runPipeline(
  files: readonly File[],
  options: PipelineOptions,
  dispatch: (event: PipelineEvent) => void,
): Promise<WrappedData | null> {
  dispatch({ type: 'start', fileNames: files.map((file) => file.name) })

  const parsed: (ParsedStatement | null)[] = files.map(() => null)
  let next = 0
  async function worker() {
    while (next < files.length) {
      const index = next++
      dispatch({ type: 'file-reading', index })
      try {
        parsed[index] = await parseStatement(files[index])
        dispatch({ type: 'file-done', index })
      } catch (error) {
        if (!(error instanceof StatementError)) console.error(error)
        dispatch({ type: 'file-failed', index, error: error instanceof StatementError ? error.code : 'unreadable' })
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, files.length) }, worker))

  const statements = parsed.filter((statement) => statement !== null)
  if (statements.length === 0) {
    dispatch({ type: 'failed', failure: 'no-statements' })
    return null
  }
  const set = mergeStatements(statements)

  let merchants: MerchantInfo[] | undefined
  if (options.ai) {
    const queries = listUnknownMerchants(set)
    if (queries.length > 0) {
      dispatch({ type: 'step', step: 'merchants' })
      dispatch({ type: 'merchants-progress', done: 0, total: queries.length })
      try {
        merchants = await enrichMerchants(queries, (done, total) => dispatch({ type: 'merchants-progress', done, total }))
      } catch (error) {
        console.error(error)
        dispatch({ type: 'ai-failed' })
      }
    }
  }

  dispatch({ type: 'step', step: 'building' })
  let wrapped = buildWrapped(set, { merchants })

  if (options.ai) {
    dispatch({ type: 'step', step: 'narrating' })
    try {
      const digest = buildDigest(wrapped)
      const narrative = sanitizeNarrative(await narrate(digest, options.tone), digest)
      wrapped = { ...wrapped, narrative }
    } catch (error) {
      console.error(error)
      dispatch({ type: 'ai-failed' })
    }
  }

  dispatch({ type: 'step', step: 'done' })
  return wrapped
}
