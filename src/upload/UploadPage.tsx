import { useEffect, useRef, useState } from 'react'
import { LockIcon } from '../app/icons'
import { kickLivery } from '../app/kick'
import { RouteLink } from '../app/RouteLink'
import { Wordmark } from '../app/Wordmark'
import { wordmarkFor } from '../app/bank-mark'
import type { BankId, Cardholder } from '../domain/types'
// The registry, not the parser's index: that one brings pdf.js into the first paint.
import { SUPPORTED_BANKS } from '../parser/registry'
import { supportedLine } from './banks'
import { cardholderDetail } from './cardholders'
import { Choice } from './Choice'
import { loadDemoStatements } from './demo'
import { Statements } from './Statements'
import { PrivacyNote } from './PrivacyNote'
import { preloadParser, type StatementFiles } from './useStatementFiles'
import './upload.css'

interface UploadPageProps {
  files: StatementFiles
  /** The banks of the statements read so far, BAC first. */
  banks: readonly BankId[]
  /** Everyone named on a card in the statements read so far. */
  cardholders: readonly Cardholder[]
  /** Keys of the cardholders whose purchases stay out. */
  excludedCardholders: readonly string[]
  onCardholderChange(key: string, included: boolean): void
  /** Personalisation with AI: on unless the person turns it off. */
  ai: boolean
  onAiChange(ai: boolean): void
  onStart(): void
  onSample(): void
  /** Set while a Wrapped built earlier is still in memory. */
  onReopen?: () => void
}

export function UploadPage({
  files,
  banks,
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
    if (count > 0) kickLivery(document.querySelector('.drop'))
  }, [count])

  // The wordmark taking another bank's name is a moment: the livery answers from the mark's side.
  const mark = wordmarkFor(banks).lines.join('/')
  const lastMark = useRef(mark)
  useEffect(() => {
    if (lastMark.current === mark) return
    lastMark.current = mark
    kickLivery(document.querySelector('.upload-wordmark'))
  }, [mark])

  // The whole window takes the drop: a PDF let go outside the area would otherwise replace the page.
  useEffect(() => {
    let depth = 0
    const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false
    function onEnter(event: DragEvent) {
      if (!carriesFiles(event)) return
      depth++
      setDragging(true)
      if (depth === 1) kickLivery(event.clientX)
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
  const canStart = someoneIncluded && files.entries.some((entry) => entry.status === 'read')

  return (
    <main className="page upload">
      <header className="upload-header">
        <Wordmark as="h1" className="upload-wordmark" banks={banks} />
        <p className="upload-lead">Tu año en plata.</p>
      </header>

      <section className="upload-files" aria-labelledby="drop-title">
        <div className="drop" data-dragging={dragging || undefined}>
          <h2 id="drop-title" className="drop-title">
            {dragging ? 'Soltalos' : 'Subí tus estados de cuenta'}
          </h2>
          {/* `role`: a list without markers of its own is not announced as one by every screen reader. */}
          <ul className="drop-list" role="list">
            <li>Los PDF de tus tarjetas de crédito o débito.</li>
            <li>También los de tus cuentas de ahorro, para tener mejores datos.</li>
            <li>Los bajás del sitio web de tu banco o de tu correo.</li>
          </ul>
          <p className="drop-banks">{supportedLine(SUPPORTED_BANKS)}</p>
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
        {files.entries.length > 0 && <Statements entries={files.entries} onRemove={files.remove} />}
      </section>

      {cardholders.length >= 2 && (
        <div className="upload-choices">
          <Choice
            multiple
            legend="¿Las compras de quién?"
            value={cardholders.flatMap(({ key }) => (excludedCardholders.includes(key) ? [] : [key]))}
            options={cardholders.map((cardholder) => ({ value: cardholder.key, label: cardholder.name, detail: cardholderDetail(cardholder) }))}
            onChange={onCardholderChange}
          />
        </div>
      )}

      <PrivacyNote on={ai} onChange={onAiChange} />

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
          <span className="button-label">Armar mi Wrapped</span>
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
          <>
            <button
              type="button"
              className="button button-text"
              onClick={() => void loadDemoStatements('bac').then(add, (error: unknown) => console.error(error))}
            >
              Cargar estados locales (dev)
            </button>
            <button
              type="button"
              className="button button-text"
              onClick={() => void loadDemoStatements('others').then(add, (error: unknown) => console.error(error))}
            >
              Cargar otros bancos (dev)
            </button>
          </>
        )}
      </div>

      <footer className="upload-footer">
        <p>
          <strong>Proyecto independiente.</strong> BAC Wrapped es un proyecto personal: no está afiliado a BAC Credomatic ni a los demás
          bancos cuyos estados de cuenta lee, y no tiene su patrocinio o aval. Los nombres y las marcas de los bancos pertenecen a sus
          dueños.
        </p>
        <p>
          <strong>No se almacena absolutamente nada de tus PDF ni de tus datos bancarios.</strong> Los PDF se leen en este dispositivo y
          nunca se envían; al cerrar la página se borra todo.
        </p>
        <p>Las cifras se calculan a partir de tus estados de cuenta y pueden no coincidir con las del banco.</p>
        <p>
          <RouteLink to="privacy">Política de privacidad</RouteLink>
        </p>
      </footer>
    </main>
  )
}
