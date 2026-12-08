import { useEffect, useRef, useState } from 'react'
import type { Tone } from '../ai/types'
import { Fitted } from '../app/Fitted'
import { Livery } from '../app/Livery'
import { Choice, type ChoiceOption } from './Choice'
import { loadDemoStatements } from './demo'
import { FileList } from './FileList'
import { preloadParser, type StatementFiles } from './useStatementFiles'
import './upload.css'

type AiChoice = 'with' | 'without'

const AI_OPTIONS: readonly ChoiceOption<AiChoice>[] = [
  {
    value: 'with',
    label: 'Con IA',
    detail: (
      <>
        <span className="choice-line">Reconoce tus comercios (bares, restaurantes, súper…) y escribe los textos.</span>
        <span className="choice-line choice-fact">
          <strong>Se envía:</strong> los nombres de los comercios con su lugar, tus totales y lo que escribiste en tus SINPE
          Móvil.
        </span>
        <span className="choice-line choice-fact">
          <strong>No se envía:</strong> tu nombre, números de cuenta o tarjeta, IBAN, referencias ni los PDF.
        </span>
      </>
    ),
  },
  {
    value: 'without',
    label: 'Sin IA',
    detail: 'Nada sale de este dispositivo. Los comercios se reconocen con una lista incluida y los textos son los de fábrica.',
  },
]

const TONE_OPTIONS: readonly ChoiceOption<Tone>[] = [
  { value: 'hype', label: 'Tuanis', detail: 'Te celebra.' },
  { value: 'roast', label: 'Sin filtro', detail: 'Te vacila.' },
]

interface UploadPageProps {
  files: StatementFiles
  /** Null until the user chooses. */
  ai: boolean | null
  tone: Tone
  onAiChange(ai: boolean): void
  onToneChange(tone: Tone): void
  onStart(): void
  onSample(): void
  /** Set while a Wrapped built earlier is still in memory. */
  onReopen?: () => void
}

export function UploadPage({ files, ai, tone, onAiChange, onToneChange, onStart, onSample, onReopen }: UploadPageProps) {
  const [dragging, setDragging] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const { add } = files

  // The whole window takes the drop: a PDF let go outside the area would otherwise replace the page.
  useEffect(() => {
    let depth = 0
    const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false
    function onEnter(event: DragEvent) {
      if (!carriesFiles(event)) return
      depth++
      setDragging(true)
      preloadParser()
    }
    function onOver(event: DragEvent) {
      if (!carriesFiles(event)) return
      event.preventDefault()
      event.dataTransfer!.dropEffect = 'copy'
    }
    function onLeave(event: DragEvent) {
      if (!carriesFiles(event)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }
    function onDrop(event: DragEvent) {
      event.preventDefault()
      depth = 0
      setDragging(false)
      if (event.dataTransfer) add(event.dataTransfer.files)
    }
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragover', onOver)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [add])

  const canStart = ai !== null && files.entries.some((entry) => entry.status === 'read')

  return (
    <main className="page upload">
      <header className="upload-header">
        <div className="upload-masthead">
          <Fitted as="h1" className="upload-wordmark" lines={['BAC', 'WRAPPED']} />
          <p className="sticker upload-unofficial">no oficial</p>
        </div>
        <p className="upload-lead">Tu año en plata, contado con tus estados de cuenta del BAC.</p>
      </header>

      <section className="upload-files" aria-labelledby="drop-title">
        <div className="drop" data-dragging={dragging || undefined}>
          <h2 id="drop-title" className="drop-title">
            {dragging ? 'Soltalos' : 'Soltá tus estados de cuenta'}
          </h2>
          <p className="drop-line">Los PDF que el BAC te manda por correo cada mes: tarjetas, cuentas o los dos.</p>
          <button
            type="button"
            className="button button-quiet drop-pick"
            onPointerEnter={preloadParser}
            onFocus={preloadParser}
            onClick={() => picker.current?.click()}
          >
            Elegir archivos
          </button>
          <input
            ref={picker}
            hidden
            type="file"
            accept="application/pdf,.pdf"
            multiple
            onChange={(event) => {
              if (event.currentTarget.files) add(event.currentTarget.files)
              event.currentTarget.value = ''
            }}
          />
        </div>
        <p className="upload-privacy">Los PDF se leen en tu navegador y no salen de este dispositivo.</p>
        {files.entries.length > 0 && <FileList entries={files.entries} onRemove={files.remove} />}
      </section>

      <div className="upload-choices">
        <Choice
          legend="¿Con inteligencia artificial?"
          value={ai === null ? null : ai ? 'with' : 'without'}
          options={AI_OPTIONS}
          onChange={(choice) => onAiChange(choice === 'with')}
        />
        {ai && <Choice compact legend="¿En qué tono?" value={tone} options={TONE_OPTIONS} onChange={onToneChange} />}
      </div>

      <div className="upload-actions">
        <button type="button" className="button button-primary" disabled={!canStart} onClick={onStart}>
          Armar mi Wrapped
        </button>
        {onReopen && (
          <button type="button" className="button button-quiet" onClick={onReopen}>
            Volver a mi Wrapped
          </button>
        )}
        <button type="button" className="button button-text" onClick={onSample}>
          Ver un ejemplo
        </button>
        {import.meta.env.DEV && (
          <button
            type="button"
            className="button button-text"
            onClick={() => void loadDemoStatements().then(add, (error: unknown) => console.error(error))}
          >
            Cargar estados locales (dev)
          </button>
        )}
      </div>

      <footer className="upload-footer">
        <p>Proyecto personal. No es un producto del BAC ni tiene relación con el banco.</p>
      </footer>

      <Livery tone="soft" />
    </main>
  )
}
