import type { WrappedData } from '../insights/types'
import { SITE_HOST } from '../site'
import type { StoryDefinition } from '../stories/types'

/** The file a story's poster is saved as. */
export function posterFileName(story: StoryDefinition, data: WrappedData): string {
  return `bac-wrapped-${data.year}-${story.id}.png`
}

/**
 * The text sent along with a shared image. Never the story's text
 * alternative: that carries every amount and name, whatever the switches say.
 */
export function shareText(data: Pick<WrappedData, 'year'>): string {
  return `Mi BAC Wrapped ${data.year} · ${SITE_HOST}`
}

/** True when the browser can share image files through the Web Share API. */
export function canShareFiles(): boolean {
  if (typeof navigator.canShare !== 'function') return false
  const probe = new File([new Uint8Array(0)], 'probe.png', { type: 'image/png' })
  return navigator.canShare({ files: [probe] })
}

/** True when the browser can put an image on the clipboard. */
export function canCopyImages(): boolean {
  return typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard?.write === 'function'
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  // Revoking synchronously cancels the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/**
 * Copies the PNG to the clipboard. Takes the promise, not the blob: Safari
 * only accepts a clipboard write whose item is created inside the click.
 */
export async function copyImage(image: Promise<Blob>): Promise<void> {
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })])
}

/**
 * Opens the system share sheet with the image, or downloads it where files
 * cannot be shared. Resolves `false`, without error, when the user dismisses
 * the sheet: nothing went out.
 */
export async function shareImage(blob: Blob, fileName: string, text: string): Promise<boolean> {
  const file = new File([blob], fileName, { type: blob.type })
  if (typeof navigator.canShare !== 'function' || !navigator.canShare({ files: [file] })) {
    downloadBlob(blob, fileName)
    return true
  }
  try {
    await navigator.share({ files: [file], text })
    return true
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return false
    throw error
  }
}
