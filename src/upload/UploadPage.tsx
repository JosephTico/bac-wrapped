import { useEffect, useRef, useState } from 'react'
import { CostaRicaFlag, GitHubIcon, LockIcon } from '../app/icons'
import { kickLivery } from '../app/kick'
import { RouteLink } from '../app/RouteLink'
import { BankRun, Opening } from './intro/OpeningHand'
import { RUN_MOST, useOpeningPhase } from './intro/opening'
import { Wordmark } from '../app/Wordmark'
import { isPlainMark, runMarks, wordmarkFor } from '../app/bank-mark'
import type { Cardholder } from '../domain/types'
// The registry, not the parser's index: that one brings pdf.js into the first paint.
import { SUPPORTED_BANKS } from '../parser/registry'
import { supportedLine } from './banks'
import { cardholderDetail } from './cardholders'
import { Choice } from './Choice'
import { loadDemoStatements } from './demo'
import { Statements } from './Statements'
import { PrivacyDialog } from './PrivacyDialog'
import { AI_HELD_NOTE, waitingToStart } from './compat'
import { preloadParser, type StatementFiles } from './useStatementFiles'
import { cue, sound } from '../sound'
import { AUTHOR, SOURCE_URL, TAGLINE } from '../site'
import { Preview } from './intro/Preview'
import './upload.css'

/** What the opening runs the wordmark's first word through: the other banks the app reads. */
const RUN_NAMES = runMarks(SUPPORTED_BANKS).slice(0, RUN_MOST)

/**
 * What the picker offers: statements as PDF, photos of them, and lists of transactions as CSV or Excel.
 * Extensions go with the MIME types, because browsers and systems report a spreadsheet's type each their own way.
 */
const ACCEPT = [
  'application/pdf',
  '.pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/csv',
  '.csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xlsx',
  'application/vnd.ms-excel',
  '.xls',
].join(',')

interface UploadPageProps {
  files: StatementFiles
  /** The wordmark's labels for the banks of the statements read so far, BAC first. */
  banks: readonly string[]
  /** Everyone named on a card in the statements read so far. */
  cardholders: readonly Cardholder[]
  /** Keys of the cardholders whose purchases stay out. */
  excludedCardholders: readonly string[]
  onCardholderChange(key: string, included: boolean): void
  /** Personalisation with AI: the person's choice, on unless they turn it off in the privacy dialog. */
  ai: boolean
  /** A statement read with AI is loaded: personalisation stays on while it is, whatever the choice. */
  aiLocked: boolean
  onAiChange(ai: boolean): void
  onStart(): void
  onSample(): void
  /** The pointer or the focus is on the way to the sample: time to fetch what it needs. */
  onSampleNear(): void
  /** Set while a Wrapped built earlier is still in memory. */
  onReopen?: () => void
}

export function UploadPage({
  files,
  banks,
  aiLocked,
  cardholders,
  excludedCardholders,
  ai,
  onCardholderChange,
  onAiChange,
  onStart,
  onSample,
  onSampleNear,
  onReopen,
}: UploadPageProps) {
  const [dragging, setDragging] = useState(false)
  const [privacyOpen, setPrivacyOpen] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const { add } = files
  // The opening: while it plays the page is its stage and cannot be reached, so the press that ends it presses nothing.
  const opening = useOpeningPhase()
  // Its run of other banks' names, when the mark shows no bank of the person's.
  const runs = RUN_NAMES.length > 0 && isPlainMark(banks)

  /** Files are in the list: the preview leaves, and the list and the start button own the page. */
  const away = files.entries.length > 0

  // Files landing in the list.
  const count = files.entries.length
  useEffect(() => {
    if (count > 0) kickLivery(document.querySelector('.drop'))
  }, [count])

  // What the files just added came to, said once when the last of them is read: all read, some, or none.
  const awaited = useRef(new Set<number>())
  useEffect(() => {
    const reading = files.entries.filter((entry) => entry.status === 'queued' || entry.status === 'reading' || entry.status === 'ai-reading')
    for (const entry of reading) awaited.current.add(entry.id)
    if (reading.length > 0 || awaited.current.size === 0) return
    const settled = files.entries.filter((entry) => awaited.current.has(entry.id))
    awaited.current.clear()
    const read = settled.filter((entry) => entry.status === 'read').length
    if (settled.length > 0) cue(read === settled.length ? 'files-read' : read === 0 ? 'files-failed' : 'files-partial')
  }, [files.entries])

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
      if (event.dataTransfer) {
        cue('drop')
        add(event.dataTransfer.files)
      }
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
  // A reading with AI under way is part of the Wrapped the person asked for: the start waits for it, or for its removal.
  const readingWithAi = files.entries.filter((entry) => entry.status === 'ai-reading').length
  const canStart = someoneIncluded && readingWithAi === 0 && files.entries.some((entry) => entry.status === 'read')

  return (
    <main className="page upload" data-opening={opening ?? undefined} data-bank-run={runs && opening === 'stage' ? '' : undefined} inert={opening !== null}>
      <header className="upload-header">
        <Wordmark as="h1" className="upload-wordmark" banks={banks}>
          {runs && opening === 'stage' && <BankRun names={RUN_NAMES} />}
        </Wordmark>
        <p className="upload-lead">{TAGLINE}</p>
        <Preview away={away} rest={dragging} hold={opening !== null} />
      </header>

      <section className="upload-files" aria-labelledby="drop-title">
        <div className="drop" data-dragging={dragging || undefined}>
          <h2 id="drop-title" className="drop-title">
            {dragging ? 'Soltalos' : 'Subí tus estados de cuenta'}
          </h2>
          {/* `role`: a list without markers of its own is not announced as one by every screen reader. */}
          <ul className="drop-list" role="list">
            <li>Los PDF de tus tarjetas de crédito o débito, o archivos de Excel/CSV con la lista de transacciones.</li>
            <li>También podés subir los de tus cuentas de ahorro para ver las estadísticas de tus SINPE.</li>
            <li>Podés bajarlos del sitio web de tu banco. Algunos bancos los envían por correo mensualmente.</li>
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
            accept={ACCEPT}
            multiple
            onChange={(event) => {
              if (event.currentTarget.files) add(event.currentTarget.files)
              event.currentTarget.value = ''
            }}
          />
          <p className="drop-privacy">
            <LockIcon />
            <span>
              Tus estados de cuenta e información de transacciones no se almacenan y se analizan de forma segura{' '}
              <span className="drop-more-wrap">
                (
                <button type="button" className="drop-more" aria-haspopup="dialog" {...sound('sheet-open')} onClick={() => setPrivacyOpen(true)}>
                  más información
                </button>
                ).
              </span>
            </span>
          </p>
        </div>
        {files.entries.length > 0 && <Statements entries={files.entries} onRemove={files.remove} onRetry={files.retryWithAi} />}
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

      <div className="upload-actions" data-three={onReopen ? '' : undefined}>
        {readingWithAi > 0 && (
          <p id="start-wait" className="upload-wait">
            {waitingToStart(readingWithAi)}
          </p>
        )}
        {/* The person had turned personalisation off, and a file read with AI holds it on: said where the start is. */}
        {aiLocked && !ai && (
          <p className="upload-wait upload-held" role="status">
            {AI_HELD_NOTE}
          </p>
        )}
        <button
          type="button"
          className="button button-primary"
          disabled={!canStart}
          aria-describedby={readingWithAi > 0 ? 'start-wait' : undefined}
          {...sound('primary')}
          onClick={() => {
            kickLivery()
            onStart()
          }}
        >
          <span className="button-label">Armar mi Wrapped</span>
        </button>
        <button type="button" className="button button-text" onPointerEnter={onSampleNear} onFocus={onSampleNear} onClick={onSample}>
          Usar datos de ejemplo
        </button>
        {onReopen && (
          <button type="button" className="button button-quiet" onClick={onReopen}>
            Volver a mi Wrapped
          </button>
        )}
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
          <CostaRicaFlag /> <strong>Proyecto independiente.</strong> BAC Wrapped es un proyecto personal creado por{' '}
          {/* A new tab: leaving this one would drop the statements already read. */}
          <a href={AUTHOR.href} target="_blank" rel="noopener">
            {AUTHOR.name}
            <span className="visually-hidden"> (se abre en otra pestaña)</span>
          </a>
          : no está afiliado a BAC ni a ningún otro banco. Los nombres y las marcas de los bancos pertenecen a sus dueños.
        </p>
        <p className="upload-footer-links">
          <RouteLink to="privacy">
            <LockIcon />
            Política de privacidad
          </RouteLink>
          <a href={SOURCE_URL} target="_blank" rel="noopener">
            <GitHubIcon />
            Código fuente
            <span className="visually-hidden"> (se abre en otra pestaña)</span>
          </a>
        </p>
      </footer>
      <Opening names={runs ? RUN_NAMES.length : 0} />
      <PrivacyDialog open={privacyOpen} ai={ai} onAiChange={onAiChange} locked={aiLocked} onClose={() => setPrivacyOpen(false)} />
    </main>
  )
}
