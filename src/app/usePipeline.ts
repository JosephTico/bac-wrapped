import { useCallback, useReducer, useRef } from 'react'
import type { WrappedData } from '../insights/types'
import type { PipelineOptions } from './pipeline'
import { initialPipelineState, pipelineReducer, type PipelineEvent } from './pipeline-state'

/** Starts fetching the pipeline chunk (pdf.js included) ahead of use. */
export function preloadPipeline(): void {
  void import('./pipeline')
}

export function usePipeline() {
  const [state, dispatch] = useReducer(pipelineReducer, initialPipelineState)
  const run = useRef(0)

  /** Resolves to null when nothing could be read, the run crashed or it was cancelled. */
  const start = useCallback(async (files: readonly File[], options: PipelineOptions): Promise<WrappedData | null> => {
    const id = ++run.current
    const send = (event: PipelineEvent) => {
      if (run.current === id) dispatch(event)
    }
    try {
      // Code-split on purpose: pdf.js must not load with the landing page.
      const { runPipeline } = await import('./pipeline')
      const result = await runPipeline(files, options, send)
      return run.current === id ? result : null
    } catch (error) {
      console.error(error)
      send({ type: 'failed', failure: 'crashed' })
      return null
    }
  }, [])

  const reset = useCallback(() => {
    run.current++
    dispatch({ type: 'reset' })
  }, [])

  return { state, start, reset }
}
