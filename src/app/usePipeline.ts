import { useCallback, useReducer, useRef } from 'react'
import type { ParsedStatement } from '../domain/types'
import type { WrappedData } from '../insights/types'
import type { PipelineOptions } from './pipeline'
import { initialPipelineState, pipelineReducer, type PipelineEvent } from './pipeline-state'

export function usePipeline() {
  const [state, dispatch] = useReducer(pipelineReducer, initialPipelineState)
  const current = useRef(0)

  /**
   * Waits for the files still being read, then builds the Wrapped. Resolves
   * to null when nothing usable came out or the run was reset meanwhile.
   */
  const run = useCallback(
    async (statements: () => Promise<ParsedStatement[]>, options: PipelineOptions): Promise<WrappedData | null> => {
      const id = ++current.current
      const send = (event: PipelineEvent) => {
        if (current.current === id) dispatch(event)
      }
      send({ type: 'start', ai: options.ai })
      try {
        const read = await statements()
        // Code-split on purpose: pdf.js and the insights engine must not load with the upload page.
        const { buildFromStatements } = await import('./pipeline')
        const result = read.length > 0 ? await buildFromStatements(read, options, send) : null
        if (!result) send({ type: 'failed' })
        return current.current === id ? result : null
      } catch (error) {
        console.error(error)
        send({ type: 'failed' })
        return null
      }
    },
    [],
  )

  const reset = useCallback(() => {
    current.current++
    dispatch({ type: 'reset' })
  }, [])

  return { state, run, reset }
}
