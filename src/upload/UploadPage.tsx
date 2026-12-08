import { Fragment, useEffect, useRef, useState } from 'react'
import { Fitted } from '../app/Fitted'
import { LockIcon, SendIcon } from '../app/icons'
import { kickLivery } from '../app/kick'
import type { Cardholder } from '../domain/types'
import { cardholderDetail } from './cardholders'
import { Choice, type ChoiceOption } from './Choice'
import { loadDemoStatements } from './demo'
import { FileList } from './FileList'
import { preloadParser, type StatementFiles } from './useStatementFiles'
import './upload.css'

type AiChoice = 'with' | 'without'

/** What an option sends or keeps: an icon, two words and one sticker per item. */
function Fact({ kind, label, items }: { kind: 'sent' | 'kept'; label: string; items?: readonly string[] }) {
  return (
    <span className="choice-fact" data-kind={kind}>
      <span className="choice-fact-label">
        {kind === 'sent' ? <SendIcon /> : <LockIcon />}
        {label}
      </span>
      {items && (
        <span className="chips">
          {items.map((item, index) => (
            <Fragment key={item}>
              {index > 0 && <span className="visually-hidden">, </span>}
              <span className="chip">{item}</span>
            </Fragment>
          ))}
        </span>
      )}
    </span>
  )
}

const AI_OPTIONS: readonly ChoiceOption<AiChoice>[] = [
  {
    value: 'with',
    label: 'Con IA',
    detail: (
      <>
        <span>Reconoce tus comercios y escribe los textos.</span>
        <Fact kind="sent" label="Se envía" items={['Comercios y lugar', 'Tus totales', 'Notas de SINPE']} />
        <Fact kind="kept" label="No se envía" items={['Tu nombre', 'Cuentas', 'Tarjetas', 'IBAN', 'Referencias', 'Los PDF']} />
      </>
    ),
  },
  {
    value: 'without',
    label: 'Sin IA',
    detail: (
      <>
        <span>Reconoce menos comercios y los textos son genéricos.</span>
        <Fact kind="kept" label="Nada sale de este dispositivo" />
      </>
    ),
  },
]

interface UploadPageProps {
  files: StatementFiles
  /** Everyone named on a card in the statements read so far. */
  cardholders: readonly Cardholder[]
  /** Keys of the cardholders whose purchases stay out. */
  excludedCardholders: readonly string[]
  onCardholderChange(key: string, included: boolean): void
  /** Null until the user chooses. */
  ai: boolean | null
  onAiChange(ai: boolean): void
  onStart(): void
  onSample(): void
  /** Set while a Wrapped built earlier is still in memory. */
  onReopen?: () => void
}

export function UploadPage({
  files,
  cardholders,
  excludedCardholders,
  ai,
  onCardholderChange,
  onAiChange,
  onStart,
  onSample,
  onReopen,
}: UploadPageProps) {
  const [dragging, setDragging] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const { add } = files

  // Files landing in the list.
  const count = files.entries.length
  useEffect(() => {
    if (count > 0) kickLivery()
  }, [count])

  // The whole window takes the drop: a PDF let go outside the area would otherwise replace the page.
  useEffect(() => {
    let depth = 0
    const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false
    function onEnter(event: DragEvent) {
      if (!carriesFiles(event)) return
      depth++
      setDragging(true)
      if (depth === 1) kickLivery()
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

  // Bank statements name no cardholder; with a choice on screen, someone has to stay checked.
  const someoneIncluded = excludedCardholders.length === 0 || excludedCardholders.length < cardholders.length
  const canStart = ai !== null && someoneIncluded && files.entries.some((entry) => entry.status === 'read')

  return (
    <main className="page upload">
      <header className="upload-header">
        <Fitted as="h1" className="upload-wordmark" lines={['BAC', 'WRAPPED']} />
        <p className="upload-lead">Tu año en plata.</p>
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
          <p className="drop-privacy">
            <LockIcon />
            Los PDF no salen de este dispositivo.
          </p>
        </div>
        {files.entries.length > 0 && <FileList entries={files.entries} onRemove={files.remove} />}
      </section>

      {cardholders.length >= 2 && (
        <div className="upload-choices">
          <Choice
            multiple
            legend="¿Las compras de quién?"
            value={cardholders.flatMap(({ key }) => (excludedCardholders.includes(key) ? [] : [key]))}
            options={cardholders.map((cardholder) => ({ value: cardholder.key, label: cardholder.name, detail: cardholderDetail(cardholder) }))}
            onChange={(key, included) => {
              kickLivery()
              onCardholderChange(key, included)
            }}
          />
        </div>
      )}

      <div className="upload-choices">
        <Choice
          legend="¿Con inteligencia artificial?"
          value={ai === null ? null : ai ? 'with' : 'without'}
          options={AI_OPTIONS}
          onChange={(choice) => {
            kickLivery()
            onAiChange(choice === 'with')
          }}
        />
      </div>

      <div className="upload-actions">
        <button
          type="button"
          className="button button-primary"
          disabled={!canStart}
          onClick={() => {
            kickLivery()
            onStart()
          }}
        >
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
    </main>
  )
}
