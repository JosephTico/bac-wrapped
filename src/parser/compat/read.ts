import { EXTRACT_LIMITS, ExtractError, extractStatements } from '../../ai/extract'
import type { ExtractInput, ExtractReading } from '../../ai/extract-contract'
import { AiReadError, type AiReadStage, type ParsedStatement } from '../../domain/types'
import { extractLines, type TextLine } from '../extract'
import { isTableFile } from '../table/detect'
import { failedControls, imageMime } from '../index'
import { prepareImage, renderPdfPages } from './images'
import { mapExtraction } from './map'
import { layoutPages, maskIdentifiers } from './text'

export interface ReadWithAiOptions {
  /** Aborts the reading; the promise then rejects with the signal's reason. */
  signal?: AbortSignal
  /** Called as the reading moves on, for the page's progress line. */
  onStage?: (stage: AiReadStage) => void
  /** The extraction call; the Worker's by default. Tests pass their own. */
  extract?: typeof extractStatements
}

/** A text layer shorter than this is a scan with stray text: it goes the image way. */
const MIN_TEXT = 200

/**
 * Reads a statement of a bank the app has no parser for (or a scan, or an
 * image) with AI: builds the masked layout text or the page images on the
 * device, asks for the first reading, checks it, and only when a check fails
 * asks for the second reading and keeps the one with fewer failed checks (the
 * first on a tie). A reading that still fails comes back with its failed
 * controls. A list of transactions (CSV or spreadsheet) goes to `readTable`,
 * loaded only then. Rejects with `AiReadError`, or with the signal's reason when aborted.
 */
export async function readWithAi(file: File, options: ReadWithAiOptions = {}): Promise<ParsedStatement[]> {
  const { signal, onStage, extract = extractStatements } = options
  if (isTableFile(file, await file.slice(0, 1024).arrayBuffer())) {
    // Lazy on purpose: the page's first paint must not fetch the list reader (the contract's entry-path rule).
    const { readTable } = await import('../table/read')
    return readTable(file, { signal, onStage })
  }
  onStage?.('preparing')
  const input = await buildInput(file)
  signal?.throwIfAborted()

  const read = async (reading: ExtractReading) => mapExtraction(await extract(input, { reading, signal }), file.name)
  onStage?.('first-reading')
  const first = await call(() => read('first'), file.name)
  onStage?.('checking')
  let best = first
  if (failuresOf(first) > 0) {
    onStage?.('second-reading')
    try {
      const second = await read('second')
      if (second.length > 0 && (first.length === 0 || failuresOf(second) < failuresOf(first))) best = second
    } catch (error) {
      // The first reading stands when the second cannot be had; an abort still aborts.
      if (signal?.aborted) throw signal.reason
      if (first.length === 0) throw toReadError(error, file.name)
    }
  }
  if (best.length === 0) throw new AiReadError('not-a-statement', file.name)
  onStage?.('done')
  return best
}

function failuresOf(statements: readonly ParsedStatement[]): number {
  return statements.length === 0 ? Number.POSITIVE_INFINITY : statements.reduce((sum, statement) => sum + failedControls(statement).length, 0)
}

async function call<T>(run: () => Promise<T>, fileName: string): Promise<T> {
  try {
    return await run()
  } catch (error) {
    throw toReadError(error, fileName)
  }
}

function toReadError(error: unknown, fileName: string): unknown {
  if (error instanceof ExtractError) return new AiReadError(error.code, fileName)
  return error instanceof AiReadError || (error instanceof DOMException && error.name === 'AbortError') ? error : new AiReadError('unavailable', fileName)
}

/** The masked layout text of a PDF with text; page images of a scan or of an image file. */
async function buildInput(file: File): Promise<ExtractInput> {
  const data = await file.arrayBuffer()
  const mime = imageMime(data)
  if (mime) return { kind: 'images', images: [await prepareImage(file, mime, EXTRACT_LIMITS.bytesPerImage, file.name)] }

  let lines: TextLine[]
  try {
    // pdf.js may detach the buffer it is given; the image way needs the bytes again.
    lines = await extractLines(data.slice(0))
  } catch (error) {
    throw new AiReadError(error instanceof Error && error.name === 'PasswordException' ? 'password-protected' : 'unreadable-image', file.name)
  }
  if (lines.reduce((sum, line) => sum + line.text.length, 0) >= MIN_TEXT) {
    const pages = layoutPages(lines)
    if (pages.length > EXTRACT_LIMITS.pages) throw new AiReadError('too-many-pages', file.name)
    return { kind: 'text', pages: pages.map((page) => maskIdentifiers(page).text) }
  }
  return { kind: 'images', images: await renderPdfPages(data, Math.min(EXTRACT_LIMITS.pages, EXTRACT_LIMITS.images), file.name) }
}
