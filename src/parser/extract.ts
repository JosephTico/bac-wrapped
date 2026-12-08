// The legacy build ships the polyfills (`Uint8Array#toHex`, …) that Node 22 and
// Safari before 18.2 lack; the modern build fails on both.
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { TextItem as PdfTextItem } from 'pdfjs-dist/types/src/display/api'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

// Browsers (window or worker scope) get the real worker; Node (Vitest) keeps
// pdf.js's built-in fake worker, which imports the worker module next to `pdf.mjs`.
const runtime = globalThis as { process?: { versions?: { node?: string } } }
if (!runtime.process?.versions?.node) GlobalWorkerOptions.workerSrc = workerUrl

/** One run of text as pdf.js placed it, in PDF points from the page's left edge. */
export interface TextItem {
  text: string
  x: number
  width: number
}

/** One visual row: items sharing a baseline on one page, left to right. */
export interface TextLine {
  /** 1-based. */
  page: number
  /** Baseline in PDF points from the bottom of the page. */
  y: number
  items: TextItem[]
  /** Items joined with one space, inner whitespace collapsed. */
  text: string
}

/** Items whose baselines differ by less than this many points share a row. */
const BASELINE_TOLERANCE = 2

/**
 * Reads the text layer of a PDF into visual rows. pdf.js may transfer (detach)
 * `data`. Rejects with pdf.js's own errors (`InvalidPDFException`,
 * `PasswordException`), which the caller maps.
 */
export async function extractLines(data: ArrayBuffer): Promise<TextLine[]> {
  const task = getDocument({ data: new Uint8Array(data), verbosity: 0 })
  try {
    const doc = await task.promise
    const lines: TextLine[] = []
    for (let page = 1; page <= doc.numPages; page++) {
      const content = await (await doc.getPage(page)).getTextContent()
      lines.push(...groupRows(page, content.items.filter(isTextItem)))
    }
    return lines
  } finally {
    await task.destroy()
  }
}

function isTextItem(item: object): item is PdfTextItem {
  return 'str' in item
}

function groupRows(page: number, items: PdfTextItem[]): TextLine[] {
  const placed = items
    .filter((item) => item.str.trim() !== '')
    .map((item) => ({ text: item.str.trim(), x: item.transform[4], width: item.width, y: item.transform[5] }))
    .sort((a, b) => b.y - a.y || a.x - b.x)

  const rows: { y: number; items: TextItem[] }[] = []
  for (const { y, ...item } of placed) {
    const row = rows.find((candidate) => Math.abs(candidate.y - y) < BASELINE_TOLERANCE)
    if (row) row.items.push(item)
    else rows.push({ y, items: [item] })
  }

  return rows
    .sort((a, b) => b.y - a.y)
    .map((row) => {
      const sorted = row.items.sort((a, b) => a.x - b.x)
      return { page, y: row.y, items: sorted, text: sorted.map((item) => item.text).join(' ').replace(/\s+/g, ' ') }
    })
}
