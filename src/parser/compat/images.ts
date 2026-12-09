import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { ExtractImageMime } from '../../ai/extract-contract'
import { AiReadError } from '../../domain/types'
import '../extract'

/** Render resolution: about 150 dpi, a 1275 × 1650 letter page. */
const DPI = 150
const MAX_LONG_SIDE = 1650
const MAX_SHORT_SIDE = 1275
const JPEG_QUALITY = 0.8

export interface PageImage {
  mime: ExtractImageMime
  /** Base64 without a `data:` prefix. */
  data: string
}

/** The size an image is sent at: within 1275 × 1650 (either orientation), never enlarged. */
export function fitWithin(width: number, height: number): { width: number; height: number } {
  const [long, short] = width >= height ? [width, height] : [height, width]
  const scale = Math.min(1, MAX_LONG_SIDE / long, MAX_SHORT_SIDE / short)
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
  return btoa(binary)
}

async function jpeg(canvas: OffscreenCanvas): Promise<PageImage> {
  return { mime: 'image/jpeg', data: await toBase64(await canvas.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY })) }
}

/** Renders every page of a PDF with no usable text at about 150 dpi, as JPEG. */
export async function renderPdfPages(data: ArrayBuffer, maxPages: number, fileName: string): Promise<PageImage[]> {
  if (typeof OffscreenCanvas === 'undefined') throw new AiReadError('unreadable-image', fileName)
  const task = getDocument({ data: new Uint8Array(data), verbosity: 0 })
  try {
    const doc = await task.promise
    if (doc.numPages > maxPages) throw new AiReadError('too-many-pages', fileName)
    const images: PageImage[] = []
    for (let number = 1; number <= doc.numPages; number++) {
      const page = await doc.getPage(number)
      const viewport = page.getViewport({ scale: DPI / 72 })
      const size = fitWithin(viewport.width, viewport.height)
      const canvas = new OffscreenCanvas(size.width, size.height)
      const context = canvas.getContext('2d')
      if (!context) throw new AiReadError('unreadable-image', fileName)
      context.fillStyle = '#fff'
      context.fillRect(0, 0, size.width, size.height)
      const scaled = page.getViewport({ scale: (DPI / 72) * (size.width / viewport.width) })
      await page.render({ canvas: canvas as unknown as HTMLCanvasElement, canvasContext: context as unknown as CanvasRenderingContext2D, viewport: scaled }).promise
      images.push(await jpeg(canvas))
    }
    return images
  } catch (error) {
    if (error instanceof AiReadError) throw error
    throw new AiReadError(error instanceof Error && error.name === 'PasswordException' ? 'password-protected' : 'unreadable-image', fileName)
  } finally {
    await task.destroy()
  }
}

/** The canvas calls `drawOnWhite` makes; an `OffscreenCanvasRenderingContext2D` satisfies it. */
export interface Painter {
  fillStyle: string | CanvasGradient | CanvasPattern
  fillRect(x: number, y: number, width: number, height: number): void
  drawImage(image: CanvasImageSource, x: number, y: number, width: number, height: number): void
}

/** Draws an image scaled onto a white page: JPEG has no alpha, so a transparent PNG would turn black behind its black text. */
export function drawOnWhite(context: Painter, image: CanvasImageSource, size: { width: number; height: number }): void {
  context.fillStyle = '#fff'
  context.fillRect(0, 0, size.width, size.height)
  context.drawImage(image, 0, 0, size.width, size.height)
}

/**
 * True when an image file can hold transparency, read from its headers only:
 * a PNG of colour type 4 or 6 (with an alpha channel) or with a `tRNS` chunk
 * before its image data; a WebP whose `VP8X` header sets the alpha flag or
 * whose lossless `VP8L` header marks alpha as used. A JPEG never does.
 */
export function hasTransparency(bytes: Uint8Array, mime: ExtractImageMime): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to))
  if (mime === 'image/png') {
    if (bytes.length < 26) return false
    if (bytes[25] === 4 || bytes[25] === 6) return true
    for (let at = 8; at + 8 <= bytes.length; at += 12 + view.getUint32(at)) {
      const type = ascii(at + 4, at + 8)
      if (type === 'tRNS') return true
      if (type === 'IDAT' || type === 'IEND') return false
    }
    return false
  }
  if (mime === 'image/webp' && bytes.length >= 30) {
    const chunk = ascii(12, 16)
    if (chunk === 'VP8X') return (bytes[20] & 0x10) !== 0
    // VP8L: signature byte, then 14 + 14 bits of size and the alpha-is-used bit (bit 28, little-endian).
    if (chunk === 'VP8L') return ((view.getUint32(21, true) >>> 28) & 1) === 1
  }
  return false
}

/** What happens to an image file before it is sent. */
export type ImagePlan =
  | { action: 'as-is' }
  /** Drawn onto white at `size` and encoded as `format`; re-encoded as JPEG if that is over the byte limit. */
  | { action: 'redraw'; size: { width: number; height: number }; format: ExtractImageMime }

/**
 * An opaque image within 150 dpi letter size and the byte limit goes as it is;
 * a larger one is scaled down to JPEG. A transparent PNG or WebP is always
 * drawn onto white (a provider may composite transparency on black and hide
 * black text), keeping its format.
 */
export function planImage(mime: ExtractImageMime, transparent: boolean, width: number, height: number, bytes: number, maxBytes: number): ImagePlan {
  const size = fitWithin(width, height)
  const fits = size.width === width && bytes <= maxBytes
  if (transparent) return { action: 'redraw', size, format: mime }
  return fits ? { action: 'as-is' } : { action: 'redraw', size, format: 'image/jpeg' }
}

/** An image file as the model gets it (see `planImage`). Rejects with `unreadable-image` when the browser cannot decode it. */
export async function prepareImage(file: Blob, mime: ExtractImageMime, maxBytes: number, fileName: string): Promise<PageImage> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new AiReadError('unreadable-image', fileName)
  }
  try {
    const transparent = mime !== 'image/jpeg' && hasTransparency(new Uint8Array(await file.arrayBuffer()), mime)
    const plan = planImage(mime, transparent, bitmap.width, bitmap.height, file.size, maxBytes)
    if (plan.action === 'as-is') return { mime, data: await toBase64(file) }
    const canvas = new OffscreenCanvas(plan.size.width, plan.size.height)
    const context = canvas.getContext('2d')
    if (!context) throw new AiReadError('unreadable-image', fileName)
    drawOnWhite(context, bitmap, plan.size)
    if (plan.format !== 'image/jpeg') {
      const blob = await canvas.convertToBlob({ type: plan.format })
      if (blob.size <= maxBytes) return { mime: plan.format, data: await toBase64(blob) }
    }
    return await jpeg(canvas)
  } finally {
    bitmap.close()
  }
}
