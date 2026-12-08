/** What the working screen shows while a Wrapped is being built. */

export type PipelineStep = 'idle' | 'reading' | 'merchants' | 'narrating' | 'done' | 'failed'

/** The phases that can use the AI layer. */
export type AiStep = 'merchants' | 'narrating'

export interface PipelineState {
  step: PipelineStep
  /** The run uses the AI layer, so it has a third stop for the narrative. */
  ai: boolean
  /** Merchants sent to the AI layer and answered so far; null when the phase runs locally. */
  merchants: { done: number; total: number } | null
  /** The phase in which the AI layer did not answer; the run went on with the built-in result. */
  aiFailedAt: AiStep | null
}

export type PipelineEvent =
  | { type: 'start'; ai: boolean }
  | { type: 'step'; step: AiStep | 'done' }
  | { type: 'merchants-progress'; done: number; total: number }
  | { type: 'ai-failed' }
  /** Nothing usable came out of the files. */
  | { type: 'failed' }
  | { type: 'reset' }

export const initialPipelineState: PipelineState = {
  step: 'idle',
  ai: false,
  merchants: null,
  aiFailedAt: null,
}

export function pipelineReducer(state: PipelineState, event: PipelineEvent): PipelineState {
  switch (event.type) {
    case 'start':
      return { ...initialPipelineState, step: 'reading', ai: event.ai }
    case 'step':
      return { ...state, step: event.step }
    case 'merchants-progress':
      return { ...state, merchants: { done: Math.min(event.done, event.total), total: event.total } }
    case 'ai-failed':
      if (state.aiFailedAt || (state.step !== 'merchants' && state.step !== 'narrating')) return state
      return { ...state, aiFailedAt: state.step }
    case 'failed':
      return { ...state, step: 'failed' }
    case 'reset':
      return initialPipelineState
  }
}

/** The stops of the working route, in order. Without AI there is no narrative to write. */
export function pipelineStops(state: PipelineState): ('reading' | AiStep)[] {
  return state.ai ? ['reading', 'merchants', 'narrating'] : ['reading', 'merchants']
}
