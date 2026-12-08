import type { CSSProperties } from 'react'
import { Fitted } from './Fitted'
import { CheckIcon } from './icons'
import { Livery } from './Livery'
import { pipelineStops, type PipelineState } from './pipeline-state'
import './working.css'

const LABELS = {
  reading: 'Leyendo tus estados',
  merchants: 'Reconociendo comercios',
  narrating: 'Escribiendo tu historia',
} as const

interface WorkingProps {
  state: PipelineState
  /** Files read so far out of those that can be read. */
  reading: { done: number; total: number }
  onBack(): void
}

export function Working({ state, reading, onBack }: WorkingProps) {
  if (state.step === 'failed') {
    return (
      <main className="page working">
        <h1 className="working-title">No encontramos movimientos en esos PDF.</h1>
        <div>
          <button type="button" className="button button-primary" onClick={onBack}>
            Probar con otros
          </button>
        </div>
        <Livery tone="full" />
      </main>
    )
  }

  const stops = pipelineStops(state)
  const at = state.step === 'done' ? stops.length : Math.max(0, stops.indexOf(state.step as (typeof stops)[number]))
  const counts = { reading, merchants: state.merchants, narrating: null }

  return (
    <main className="page working">
      <h1 className="visually-hidden">Armando tu Wrapped</h1>
      <ol className="route">
        {stops.map((stop, index) => {
          const status = index < at ? 'passed' : index === at ? 'current' : 'later'
          const count = status === 'later' ? null : counts[stop]
          const progress = count && count.total > 0 ? count.done / count.total : null
          return (
            <li
              key={stop}
              className="route-stop"
              data-status={status}
              data-indeterminate={(status === 'current' && progress === null) || undefined}
              style={{ '--progress': status === 'passed' ? 1 : (progress ?? 0) } as CSSProperties}
            >
              <span className="route-mark" aria-hidden="true">
                <svg className="route-ring" viewBox="0 0 28 28">
                  <circle className="route-ring-track" cx="14" cy="14" r="12.5" />
                  <circle className="route-ring-fill" cx="14" cy="14" r="12.5" pathLength="1" />
                </svg>
                {status === 'passed' && <CheckIcon />}
              </span>
              <div className="route-text">
                {status === 'current' ? (
                  <Fitted as="p" className="route-label" lines={[LABELS[stop]]} />
                ) : (
                  <p className="route-label">{LABELS[stop]}</p>
                )}
                {count && (
                  <p className="route-detail">
                    {count.done} de {count.total}
                  </p>
                )}
                {state.aiFailedAt === stop && <p className="route-note">La IA no respondió. Seguimos con los textos de fábrica.</p>}
              </div>
            </li>
          )
        })}
      </ol>
      <p className="visually-hidden" role="status">
        {at < stops.length ? LABELS[stops[at]] : ''}
      </p>
      <Livery tone="full" />
    </main>
  )
}
