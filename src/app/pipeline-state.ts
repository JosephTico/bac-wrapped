import type { StatementErrorCode } from '../domain/types'

/** A file the parser rejected, or `unreadable` when it failed for any other reason. */
export type FileFailure = StatementErrorCode | 'unreadable'

export interface FileStatus {
  name: string
  state: 'queued' | 'reading' | 'done' | 'failed'
  error?: FileFailure
}

export type PipelineStep = 'idle' | 'reading' | 'merchants' | 'building' | 'narrating' | 'done' | 'failed'

export interface PipelineState {
  step: PipelineStep
  files: FileStatus[]
  /** Merchant enrichment progress; null until it starts or when it is skipped. */
  merchants: { done: number; total: number } | null
  /** An AI call failed and the result uses local names and copy. */
  aiFailed: boolean
  /** Why `step` is `failed`. */
  failure: 'no-statements' | 'crashed' | null
}

export type PipelineEvent =
  | { type: 'start'; fileNames: string[] }
  | { type: 'file-reading'; index: number }
  | { type: 'file-done'; index: number }
  | { type: 'file-failed'; index: number; error: FileFailure }
  | { type: 'step'; step: 'merchants' | 'building' | 'narrating' | 'done' }
  | { type: 'merchants-progress'; done: number; total: number }
  | { type: 'ai-failed' }
  | { type: 'failed'; failure: 'no-statements' | 'crashed' }
  | { type: 'reset' }

export const initialPipelineState: PipelineState = {
  step: 'idle',
  files: [],
  merchants: null,
  aiFailed: false,
  failure: null,
}

export function pipelineReducer(state: PipelineState, event: PipelineEvent): PipelineState {
  switch (event.type) {
    case 'start':
      return {
        ...initialPipelineState,
        step: 'reading',
        files: event.fileNames.map((name) => ({ name, state: 'queued' })),
      }
    case 'file-reading':
      return updateFile(state, event.index, { state: 'reading' })
    case 'file-done':
      return updateFile(state, event.index, { state: 'done' })
    case 'file-failed':
      return updateFile(state, event.index, { state: 'failed', error: event.error })
    case 'step':
      return { ...state, step: event.step }
    case 'merchants-progress':
      return { ...state, merchants: { done: Math.min(event.done, event.total), total: event.total } }
    case 'ai-failed':
      return state.aiFailed ? state : { ...state, aiFailed: true }
    case 'failed':
      return { ...state, step: 'failed', failure: event.failure }
    case 'reset':
      return initialPipelineState
  }
}

function updateFile(state: PipelineState, index: number, patch: Partial<FileStatus>): PipelineState {
  if (!state.files[index]) return state
  return { ...state, files: state.files.with(index, { ...state.files[index], ...patch }) }
}

/** Files that finished, read or not, for the reading progress bar. */
export function settledFiles(state: PipelineState): number {
  return state.files.filter((file) => file.state === 'done' || file.state === 'failed').length
}

export function failedFiles(state: PipelineState): FileStatus[] {
  return state.files.filter((file) => file.state === 'failed')
}
