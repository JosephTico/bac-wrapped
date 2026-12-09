import { useEffect, useRef, useState } from 'react'
import { openModal, useLightDismiss } from '../app/modal'
import type { WrappedData } from '../insights/types'
import type { StoryDefinition } from '../stories/types'
import { DEFAULT_POSTER_OPTIONS, defaultPosterOptions, type PosterOptions } from './options'
import { renderPoster } from './poster'
import { canCopyImages, canShareFiles, copyImage, downloadBlob, posterFileName, shareImage, shareText } from './share'
import { shownWith } from './shown'
import { cue, silent, type Job } from '../sound'
import './share.css'

interface ShareSheetProps {
  /** The story to share; null closes the sheet. */
  story: StoryDefinition | null
  /** The theme the player shows the story in. */
  theme: string
  data: WrappedData
  onClose(): void
}

/**
 * The share sheet: a bottom panel with the poster preview, the share
 * actions and the switches that change what the poster prints. A native
 * modal `<dialog>`, so `Esc`, the back gesture and a tap outside close it.
 */
export function ShareSheet({ story, theme, data, onClose }: ShareSheetProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const body = useRef<HTMLDivElement>(null)
  useLightDismiss(dialog)
  const [chosen, setChosen] = useState<{ story: StoryDefinition; options: PosterOptions } | null>(null)
  const [shown, setShown] = useState<{ story: StoryDefinition; theme: string } | null>(null)
  /** The picture and its text alternative are set together, so the words never describe another picture. */
  const [preview, setPreview] = useState<{ url: string; alt: string } | null>(null)
  const [status, setStatus] = useState<'idle' | 'shared' | 'saved' | 'copied' | 'failed'>('idle')
  const [shareable] = useState(canShareFiles)
  const [copyable] = useState(canCopyImages)
  const blob = useRef<Promise<Blob> | null>(null)

  // Keeps the last story on screen while the panel slides out.
  if (story && (shown?.story !== story || shown.theme !== theme)) setShown({ story, theme })
  const current = shown?.story ?? null
  // Each story opens with its own defaults; a choice lasts only until the sheet closes.
  const [defaults, setDefaults] = useState<{ story: StoryDefinition | null; options: PosterOptions }>({ story: null, options: DEFAULT_POSTER_OPTIONS })
  if (defaults.story !== current) setDefaults({ story: current, options: current ? defaultPosterOptions(current) : DEFAULT_POSTER_OPTIONS })
  const options = chosen && chosen.story === current ? chosen.options : defaults.options

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (story && !element.open) openModal(element, body.current)
    else if (!story && element.open) element.close()
  }, [story])

  // Web Share and the clipboard need the click's user activation, which a
  // long await uses up: render ahead so a click only awaits a settled promise.
  useEffect(() => {
    if (!story) return
    let url: string | null = null
    let stale = false
    const rendering = renderPoster(story, data, { ...options, theme })
    blob.current = rendering
    rendering.then(
      (image) => {
        if (stale) return
        url = URL.createObjectURL(image)
        setPreview({ url, alt: story.describe(data, shownWith(options, data)) })
        setStatus('idle')
      },
      (error: unknown) => {
        console.error(error)
        if (!stale) setStatus('failed')
      },
    )
    return () => {
      stale = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [story, theme, data, options])

  /** Runs one of the sheet's actions and says how it went, to the eye and to the ear at once. `false` from the action: the person called it off. */
  async function run(action: (image: Promise<Blob>) => Promise<boolean | void>, done: 'shared' | 'saved' | 'copied') {
    if (!blob.current) return
    try {
      if ((await action(blob.current)) === false) return setStatus('idle')
      setStatus(done)
      cue(done satisfies Job)
    } catch (error) {
      console.error(error)
      setStatus('failed')
      cue('failed')
    }
  }

  const fileName = current ? posterFileName(current, data) : ''
  const toggle = (key: keyof PosterOptions) => {
    if (current) setChosen({ story: current, options: { ...options, [key]: !options[key] } })
  }

  return (
    <dialog
      ref={dialog}
      className="share-sheet"
      data-theme="ticket"
      aria-label="Compartir"
      onClose={() => {
        // Its button, Esc, the back gesture or a tap outside: one cue for all of them.
        cue('sheet-close')
        setChosen(null)
        onClose()
      }}
      // A press outside closes it: `closedby` where the browser has it, `useLightDismiss` elsewhere.
      {...{ closedby: 'any' }}
    >
      {/* Where the focus rests when a finger or a mouse opens the sheet: see `openModal`. */}
      <div ref={body} className="share-sheet-body">
        <div className="share-preview" data-theme={shown?.theme} aria-busy={preview === null}>
          {preview && <img src={preview.url} alt={preview.alt} width={1080} height={1920} />}
        </div>

        <div className="share-controls">
          <div className="share-actions">
            {shareable && current && (
              <button
                type="button"
                className="share-button share-button-primary"
                // The three actions are heard when what they did is known, not when they are pressed.
                {...silent}
                onClick={() => run(async (image) => shareImage(await image, fileName, shareText(data)), 'shared')}
              >
                Compartir
              </button>
            )}
            <button
              type="button"
              className={shareable ? 'share-button' : 'share-button share-button-primary'}
              {...silent}
              onClick={() => run(async (image) => downloadBlob(await image, fileName), 'saved')}
            >
              Descargar
            </button>
            {copyable && (
              <button type="button" className="share-button" {...silent} onClick={() => run(copyImage, 'copied')}>
                <span className="share-swap" data-shown={status !== 'copied' || undefined}>
                  Copiar imagen
                </span>
                <span className="share-swap" data-shown={status === 'copied' || undefined} aria-hidden={status !== 'copied'}>
                  Copiada
                </span>
              </button>
            )}
          </div>

          {/* Each switch says what the image shows when it is on. */}
          <label className="share-switch">
            <span>Mostrar montos</span>
            <input type="checkbox" role="switch" checked={!options.hideAmounts} onChange={() => toggle('hideAmounts')} />
          </label>
          {current?.hidesNames && (
            <label className="share-switch">
              <span>Mostrar nombres</span>
              <input type="checkbox" role="switch" checked={!options.hideNames} onChange={() => toggle('hideNames')} />
            </label>
          )}
          {current?.hidesDescriptions && (
            <label className="share-switch">
              <span>Mostrar descripciones</span>
              <input type="checkbox" role="switch" checked={!options.hideDescriptions} onChange={() => toggle('hideDescriptions')} />
            </label>
          )}

          {/* What the last action came to: seen here as it is heard. */}
          <p className="share-status" role="status" data-done={status === 'shared' || status === 'saved' || undefined}>
            {status === 'failed' ? 'No se pudo crear la imagen. Probá de nuevo.' : status === 'shared' ? 'Compartida.' : status === 'saved' ? 'Descargada.' : ''}
          </p>
        </div>

        <form method="dialog" className="share-close">
          <button type="submit" className="share-icon-button" aria-label="Cerrar" {...silent}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </form>
      </div>
    </dialog>
  )
}
