import { describe, expect, it } from 'vitest'
import { failedFiles, initialPipelineState, pipelineReducer, settledFiles, type PipelineEvent } from './pipeline-state'

const run = (...events: PipelineEvent[]) => events.reduce(pipelineReducer, initialPipelineState)

describe('pipelineReducer', () => {
  it('queues every file on start', () => {
    const state = run({ type: 'start', fileNames: ['a.pdf', 'b.pdf'] })
    expect(state.step).toBe('reading')
    expect(state.files.map((f) => f.state)).toEqual(['queued', 'queued'])
  })

  it('tracks each file to done or failed', () => {
    const state = run(
      { type: 'start', fileNames: ['a.pdf', 'b.pdf', 'c.pdf'] },
      { type: 'file-reading', index: 0 },
      { type: 'file-reading', index: 1 },
      { type: 'file-done', index: 0 },
      { type: 'file-failed', index: 1, error: 'password-protected' },
    )
    expect(state.files.map((f) => f.state)).toEqual(['done', 'failed', 'queued'])
    expect(settledFiles(state)).toBe(2)
    expect(failedFiles(state)).toEqual([{ name: 'b.pdf', state: 'failed', error: 'password-protected' }])
  })

  it('ignores events for files it does not know', () => {
    const before = run({ type: 'start', fileNames: ['a.pdf'] })
    expect(pipelineReducer(before, { type: 'file-done', index: 5 })).toBe(before)
  })

  it('keeps the AI failure once set and through later steps', () => {
    const state = run(
      { type: 'start', fileNames: ['a.pdf'] },
      { type: 'step', step: 'merchants' },
      { type: 'ai-failed' },
      { type: 'step', step: 'narrating' },
      { type: 'ai-failed' },
      { type: 'step', step: 'done' },
    )
    expect(state.aiFailed).toBe(true)
    expect(state.step).toBe('done')
  })

  it('clamps merchant progress to the total', () => {
    const state = run({ type: 'merchants-progress', done: 70, total: 60 })
    expect(state.merchants).toEqual({ done: 60, total: 60 })
  })

  it('clears a previous run on start and on reset', () => {
    const failed = run({ type: 'start', fileNames: ['a.pdf'] }, { type: 'ai-failed' }, { type: 'failed', failure: 'crashed' })
    expect(pipelineReducer(failed, { type: 'start', fileNames: ['b.pdf'] })).toMatchObject({
      step: 'reading',
      aiFailed: false,
      failure: null,
    })
    expect(pipelineReducer(failed, { type: 'reset' })).toBe(initialPipelineState)
  })
})
