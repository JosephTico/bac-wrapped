import { formatCount, formatLongDate } from '../format'
import type { WrappedData } from '../insights/types'
import { FILE_FAILURE_MESSAGES } from './messages'
import { failedFiles, type PipelineState } from './pipeline-state'

interface ReadyProps {
  data: WrappedData
  state: PipelineState
  onPlay(): void
  onRestart(): void
}

function dateRange(from: string, to: string): string {
  const [fromYear, toYear] = [from.slice(0, 4), to.slice(0, 4)]
  const start = fromYear === toYear ? formatLongDate(from) : `${formatLongDate(from)} de ${fromYear}`
  return `Del ${start} al ${formatLongDate(to)} de ${toYear}`
}

export function Ready({ data, state, onPlay, onRestart }: ReadyProps) {
  const { coverage } = data
  const failed = failedFiles(state)
  const rows: [string, number][] = [
    ['Estados de cuenta', coverage.statements],
    ['Tarjetas', coverage.cards],
    ['Cuentas', coverage.bankAccounts],
  ]

  return (
    <main className="screen ready">
      <h1 className="screen-title">{data.firstName ? `Listo, ${data.firstName}` : 'Listo'}</h1>
      <p className="ready-range">{dateRange(coverage.from, coverage.to)}</p>
      <dl className="ready-stats">
        {rows.map(([label, value]) => (
          <div key={label} className="ready-stat">
            <dt>{label}</dt>
            <dd>{formatCount(value)}</dd>
          </div>
        ))}
      </dl>

      {state.aiFailed && <p className="ready-note">La IA no respondió: los nombres de comercio y los textos son los de base.</p>}

      {failed.length > 0 && (
        <section className="ready-note" aria-labelledby="ready-failed">
          <h2 id="ready-failed" className="ready-note-title">
            {failed.length === 1 ? 'Un archivo quedó por fuera' : `${formatCount(failed.length)} archivos quedaron por fuera`}
          </h2>
          <ul className="working-files">
            {failed.map((file, index) => (
              <li key={index} className="working-file" data-state="failed">
                <span className="working-file-name">{file.name}</span>
                <span className="working-file-state">{FILE_FAILURE_MESSAGES[file.error ?? 'unreadable']}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="screen-actions">
        <button type="button" className="button button-primary" onClick={onPlay}>
          Ver mi año
        </button>
        <button type="button" className="button button-quiet" onClick={onRestart}>
          Empezar de nuevo
        </button>
      </div>
    </main>
  )
}
