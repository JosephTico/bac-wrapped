import { describe, expect, it } from 'vitest'
import { initialPipelineState, pipelineReducer, pipelineStops, type PipelineEvent } from './pipeline-state'

const run = (...events: PipelineEvent[]) => events.reduce(pipelineReducer, initialPipelineState)

describe('pipelineReducer', () => {
  it('starts at the reading stop', () => {
    expect(run({ type: 'start', ai: true })).toMatchObject({ step: 'reading', ai: true, merchants: null, aiFailedAt: null })
  })

  it('has a narrative stop only with AI', () => {
    expect(pipelineStops(run({ type: 'start', ai: true }))).toEqual(['reading', 'merchants', 'narrating'])
    expect(pipelineStops(run({ type: 'start', ai: false }))).toEqual(['reading', 'merchants'])
  })

  it('clamps merchant progress to the total', () => {
    const state = run({ type: 'start', ai: true }, { type: 'step', step: 'merchants' }, { type: 'merchants-progress', done: 70, total: 60 })
    expect(state.merchants).toEqual({ done: 60, total: 60 })
  })

  it('remembers the stop where the AI did not answer, through the end of the run', () => {
    const state = run(
      { type: 'start', ai: true },
      { type: 'step', step: 'merchants' },
      { type: 'step', step: 'narrating' },
      { type: 'ai-failed' },
      { type: 'step', step: 'done' },
    )
    expect(state).toMatchObject({ step: 'done', aiFailedAt: 'narrating' })
  })

  it('keeps the first AI failure', () => {
    const state = run(
      { type: 'start', ai: true },
      { type: 'step', step: 'merchants' },
      { type: 'ai-failed' },
      { type: 'step', step: 'narrating' },
      { type: 'ai-failed' },
    )
    expect(state.aiFailedAt).toBe('merchants')
  })

  it('clears a previous run on start and on reset', () => {
    const failed = run({ type: 'start', ai: true }, { type: 'step', step: 'merchants' }, { type: 'ai-failed' }, { type: 'failed' })
    expect(failed.step).toBe('failed')
    expect(pipelineReducer(failed, { type: 'start', ai: false })).toEqual({ ...initialPipelineState, step: 'reading' })
    expect(pipelineReducer(failed, { type: 'reset' })).toBe(initialPipelineState)
  })
})
