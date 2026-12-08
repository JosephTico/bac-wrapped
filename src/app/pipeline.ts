/**
 * The statement-to-Wrapped pipeline. Loaded with a dynamic `import()` so
 * pdf.js and the insights engine stay out of the first paint.
 *
 * It runs in two halves: `parseStatement` for each file as it is added, and
 * `buildFromStatements` once the user starts.
 */

import { enrichMerchants, narrate } from '../ai/client'
import type { Tone } from '../ai/types'
import type { ParsedStatement } from '../domain/types'
import { loadRates } from '../fx/rates'
import { buildDigest, buildWrapped, listUnknownMerchants, sanitizeNarrative } from '../insights'
import type { MerchantInfo, WrappedData } from '../insights/types'
import { mergeStatements } from '../parser'
import type { PipelineEvent } from './pipeline-state'

export { parseStatement } from '../parser'

export interface PipelineOptions {
  /** Send merchant names and an anonymous digest to the AI layer. */
  ai: boolean
  tone: Tone
}

/**
 * Resolves to null when the statements hold no movements. When the AI layer
 * does not answer, the run goes on with the built-in names and copy.
 */
export async function buildFromStatements(
  statements: ParsedStatement[],
  options: PipelineOptions,
  dispatch: (event: PipelineEvent) => void,
): Promise<WrappedData | null> {
  const set = mergeStatements(statements)
  if (set.transactions.length === 0) return null

  // Starts with the merchant step and runs with or without AI: every dollar amount needs its day's rate.
  const dates = set.transactions.map((tx) => tx.date).sort()
  const rates = loadRates(dates[0], dates.at(-1)!)

  dispatch({ type: 'step', step: 'merchants' })
  let aiAnswers = options.ai
  let merchants: MerchantInfo[] | undefined
  if (options.ai) {
    const queries = listUnknownMerchants(set)
    if (queries.length > 0) {
      dispatch({ type: 'merchants-progress', done: 0, total: queries.length })
      try {
        merchants = await enrichMerchants(queries, (done, total) => dispatch({ type: 'merchants-progress', done, total }))
      } catch (error) {
        console.error(error)
        aiAnswers = false
        dispatch({ type: 'ai-failed' })
      }
    }
  }

  // Lets the step just dispatched reach the screen before the synchronous build.
  await new Promise((resolve) => setTimeout(resolve))
  let wrapped = buildWrapped(set, { merchants, rates: await rates })

  // After a failed first call the screen has already said the copy is the built-in one.
  if (aiAnswers) {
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
