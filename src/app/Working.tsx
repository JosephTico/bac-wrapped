import type { CSSProperties } from 'react'
import type { BankId } from '../domain/types'
import { markRows } from './bank-mark'
import { Fitted } from './Fitted'
import { CheckIcon } from './icons'
import { pipelineStops, type PipelineState } from './pipeline-state'
import { Wordmark } from './Wordmark'
import './working.css'

/** A screen change moves no focus by itself: land it on the new screen's heading. */
const focusOnArrival = (heading: HTMLElement | null) => heading?.focus({ preventScroll: true })

const LABELS = {
  reading: 'Leyendo tus estados de cuenta',
  merchants: 'Reconociendo comercios',
  narrating: 'Escribiendo tu historia',
} as const

interface WorkingProps {
  state: PipelineState
  /** Files read so far out of those that can be read. */
  reading: { done: number; total: number }
  /** The banks of the statements being read, BAC first. */
  banks: readonly BankId[]
  onBack(): void
}

export function Working({ state, reading, banks, onBack }: WorkingProps) {
  if (state.step === 'failed') {
    return (
      <main className="page working">
        <h1 className="working-title">No encontramos movimientos en esos PDF.</h1>
        <div>
          <button type="button" className="button button-primary" onClick={onBack}>
            Probar con otros
          </button>
        </div>
      </main>
    )
  }

  const stops = pipelineStops(state)
  const at = state.step === 'done' ? stops.length : Math.max(0, stops.indexOf(state.step as (typeof stops)[number]))
  const counts = { reading, merchants: state.merchants, narrating: null }

  return (
    <main
      className="page working"
      data-banked={markRows(banks) > 0 || undefined}
      style={{ '--mark-rows': markRows(banks) } as CSSProperties}
    >
      <Wordmark as="p" className="working-wordmark" banks={banks} />
      <h1 ref={focusOnArrival} className="visually-hidden" tabIndex={-1}>
        Armando tu Wrapped
      </h1>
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
                {state.aiFailedAt === stop && <p className="route-note">La inteligencia artificial no respondió. Seguimos sin personalizar.</p>}
              </div>
            </li>
          )
        })}
      </ol>
      <p className="visually-hidden" role="status">
        {at < stops.length ? LABELS[stops[at]] : ''}
      </p>
    </main>
  )
}
