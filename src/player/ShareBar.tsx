import { useEffect, useRef, useState } from 'react'
import type { WrappedData } from '../insights/types'
import { renderPoster } from '../share/poster'
import { canShareFiles, downloadBlob, shareImage } from '../share/share'
import type { StoryDefinition } from '../stories/types'

/** Render once the story's entrance has played, so encoding does not drop frames. */
const PRERENDER_DELAY_MS = 1500

interface ShareBarProps {
  story: StoryDefinition
  data: WrappedData
  /** True while the share sheet is open or the image is still rendering; the player pauses meanwhile. */
  onBusyChange(busy: boolean): void
}

export function ShareBar({ story, data, onBusyChange }: ShareBarProps) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [shareable] = useState(canShareFiles)
  const poster = useRef<Promise<Blob> | null>(null)
  const fileName = `bac-wrapped-${data.year}-${story.id}.png`

  // Web Share needs the click's user activation, which a long await can use up:
  // render ahead so the click only awaits a settled promise.
  useEffect(() => {
    const timer = setTimeout(() => {
      poster.current ??= renderPoster(story, data)
    }, PRERENDER_DELAY_MS)
    return () => clearTimeout(timer)
  }, [story, data])

  async function run(action: (blob: Blob) => Promise<void> | void) {
    setBusy(true)
    setFailed(false)
    onBusyChange(true)
    try {
      poster.current ??= renderPoster(story, data)
      await action(await poster.current)
    } catch (error) {
      console.error(error)
      poster.current = null
      setFailed(true)
    } finally {
      setBusy(false)
      onBusyChange(false)
    }
  }

  return (
    <div className="player-share">
      {failed && (
        <p className="player-share-error" role="alert">
          No pudimos crear la imagen.
        </p>
      )}
      {shareable && (
        <button
          type="button"
          className="player-share-button"
          disabled={busy}
          onClick={() => run((blob) => shareImage(blob, fileName, story.describe(data)))}
        >
          Compartir
        </button>
      )}
      <button
        type="button"
        className="player-share-button"
        disabled={busy}
        onClick={() => run((blob) => downloadBlob(blob, fileName))}
      >
        Descargar
      </button>
    </div>
  )
}
