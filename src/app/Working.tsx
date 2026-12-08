import { FILE_FAILURE_MESSAGES, FILE_STATE_LABELS, STEP_LABELS } from './messages'
import { settledFiles, type PipelineState } from './pipeline-state'

interface WorkingProps {
  state: PipelineState
  onBack(): void
}

export function Working({ state, onBack }: WorkingProps) {
  if (state.step === 'failed') {
    return (
      <main className="screen working">
        <h1 className="screen-title">
          {state.failure === 'no-statements' ? 'No pudimos leer ninguno de los archivos' : 'Algo falló al armar tu año'}
        </h1>
        <FileList state={state} />
        <div className="screen-actions">
          <button type="button" className="button button-primary" onClick={onBack}>
            Probar con otros archivos
          </button>
        </div>
      </main>
    )
  }

  const step = state.step === 'idle' ? 'reading' : state.step
  return (
    <main className="screen working">
      <h1 className="screen-title" role="status">
        {STEP_LABELS[step]}
      </h1>
      {step === 'reading' && (
        <progress className="working-progress" aria-label="Archivos leídos" max={state.files.length || 1} value={settledFiles(state)} />
      )}
      {step === 'merchants' && state.merchants && (
        <progress
          className="working-progress"
          aria-label="Comercios reconocidos"
          max={state.merchants.total}
          value={state.merchants.done}
        />
      )}
      {(step === 'building' || step === 'narrating') && <progress className="working-progress" aria-label={STEP_LABELS[step]} />}
      <FileList state={state} />
      <div className="screen-actions">
        <button type="button" className="button button-quiet" onClick={onBack}>
          Cancelar
        </button>
      </div>
    </main>
  )
}

function FileList({ state }: { state: PipelineState }) {
  return (
    <ul className="working-files">
      {state.files.map((file, index) => (
        <li key={index} className="working-file" data-state={file.state}>
          <span className="working-file-name">{file.name}</span>
          <span className="working-file-state">
            {file.state === 'failed' ? FILE_FAILURE_MESSAGES[file.error ?? 'unreadable'] : FILE_STATE_LABELS[file.state]}
          </span>
        </li>
      ))}
    </ul>
  )
}
