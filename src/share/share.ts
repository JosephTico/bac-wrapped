/** True when the browser can share image files through the Web Share API. */
export function canShareFiles(): boolean {
  if (typeof navigator.canShare !== 'function') return false
  const probe = new File([new Uint8Array(0)], 'probe.png', { type: 'image/png' })
  return navigator.canShare({ files: [probe] })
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
 * Opens the share sheet with the image, or downloads it where files cannot
 * be shared. Resolves without error when the user dismisses the sheet.
 */
export async function shareImage(blob: Blob, fileName: string, text: string): Promise<void> {
  const file = new File([blob], fileName, { type: blob.type })
  if (typeof navigator.canShare !== 'function' || !navigator.canShare({ files: [file] })) {
    downloadBlob(blob, fileName)
    return
  }
  try {
    await navigator.share({ files: [file], text })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return
    throw error
  }
}
