import { useEffect, useId, useState, type DragEvent } from 'react'
import { loadDemoStatements } from './demo'
import './upload.css'

interface LandingProps {
  onStart(files: File[], ai: boolean): void
  onSample(): void
  /** Called once the user shows intent to load files, to fetch the pipeline early. */
  onIntent(): void
}

const fileKey = (file: File) => `${file.name}:${file.size}:${file.lastModified}`

export function Landing({ onStart, onSample, onIntent }: LandingProps) {
  const [files, setFiles] = useState<File[]>([])
  const [ai, setAi] = useState(true)
  const [dragging, setDragging] = useState(false)
  const [demo, setDemo] = useState<'idle' | 'loading' | 'failed'>('idle')
  const aiDetailId = useId()

  function addFiles(added: Iterable<File>) {
    onIntent()
    setFiles((current) => {
      const seen = new Set(current.map(fileKey))
      return [...current, ...Array.from(added).filter((file) => !seen.has(fileKey(file)))]
    })
  }

  // A file dropped outside the zone would otherwise replace the page with the PDF.
  useEffect(() => {
    const block = (event: globalThis.DragEvent) => event.preventDefault()
    window.addEventListener('dragover', block)
    window.addEventListener('drop', block)
    return () => {
      window.removeEventListener('dragover', block)
      window.removeEventListener('drop', block)
    }
  }, [])

  function onDragOver(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setDragging(true)
  }

  function onDragLeave(event: DragEvent<HTMLElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
  }

  function onDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault()
    setDragging(false)
    addFiles(event.dataTransfer.files)
  }

  async function loadDemo() {
    setDemo('loading')
    onIntent()
    try {
      onStart(await loadDemoStatements(), ai)
    } catch (error) {
      console.error(error)
      setDemo('failed')
    }
  }

  return (
    <main className="screen landing">
      <header className="landing-header">
        <h1 className="landing-title">BAC Wrapped</h1>
        <p className="landing-lead">Tu año en plata, contado en historias.</p>
      </header>

      <section
        className="upload-zone"
        data-dragging={dragging || undefined}
        aria-labelledby="upload-title"
        onDragEnter={onDragOver}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <h2 id="upload-title" className="upload-title">
          Subí tus estados de cuenta
        </h2>
        <p className="upload-hint">Los PDF de tarjetas y cuentas que BAC te manda por correo. Se leen en tu navegador.</p>
        <label className="button button-secondary upload-pick">
          Elegir PDF
          <input
            className="visually-hidden"
            type="file"
            accept="application/pdf,.pdf"
            multiple
            onChange={(event) => {
              if (event.currentTarget.files) addFiles(event.currentTarget.files)
              event.currentTarget.value = ''
            }}
          />
        </label>
      </section>

      {files.length > 0 && (
        <ul className="upload-files" aria-label="Archivos elegidos">
          {files.map((file) => (
            <li key={fileKey(file)} className="upload-file">
              <span className="upload-file-name">{file.name}</span>
              <button
                type="button"
                className="button button-quiet"
                aria-label={`Quitar ${file.name}`}
                onClick={() => setFiles((current) => current.filter((other) => other !== file))}
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="upload-ai">
        <label className="upload-ai-label">
          <input
            type="checkbox"
            checked={ai}
            aria-describedby={aiDetailId}
            onChange={(event) => setAi(event.currentTarget.checked)}
          />
          Usar IA para reconocer comercios y escribir los textos
        </label>
        <p id={aiDetailId} className="upload-ai-detail">
          Con IA se envían los nombres de comercio con su lugar, totales sin datos personales y las descripciones de tus
          SINPE Móvil. Nunca tu nombre, tus números de cuenta o tarjeta, ni los PDF. Sin IA, nada sale de tu
          dispositivo.
        </p>
      </div>

      <div className="landing-actions">
        <button
          type="button"
          className="button button-primary"
          disabled={files.length === 0}
          onClick={() => onStart(files, ai)}
        >
          Armar mi año
        </button>
        <button type="button" className="button button-secondary" onClick={onSample}>
          Ver un ejemplo
        </button>
        {import.meta.env.DEV && (
          <button type="button" className="button button-quiet" disabled={demo === 'loading'} onClick={loadDemo}>
            {demo === 'failed' ? 'No se pudieron cargar; reintentar' : 'Cargar estados locales (dev)'}
          </button>
        )}
      </div>

      <footer className="landing-footer">
        <p>Proyecto personal sin relación con BAC Credomatic.</p>
      </footer>
    </main>
  )
}
