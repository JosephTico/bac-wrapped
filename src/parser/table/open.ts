import { AiReadError } from '../../domain/types'
import { type Cell, looksLikeAmount, looksLikeDate } from './cells'
import { decodeText, parseDelimited } from './text'

/** Larger than any year of movements a bank site exports; the device would struggle before the reading does. */
export const MAX_TABLE_BYTES = 30_000_000

/** An HTML page, an HTML table or an Excel 2003 XML workbook, which bank sites save under an `.xls` name. */
const MARKUP = /^\s*<(?:!DOCTYPE\s+html|html|table|\?xml[^>]*>\s*(?:<\?mso-application[^>]*>\s*)?<Workbook)|<table[\s>]/i

/**
 * The rows of the list a file holds: a workbook (zip or OLE container) or a
 * markup table through SheetJS, loaded only now; any other text as delimited
 * text. Of several sheets (or several HTML tables), the first that holds a
 * row with a date and an amount is the list; the others are ignored.
 * Rejects with `unreadable-file` when the file cannot be opened, `too-large`
 * past `MAX_TABLE_BYTES`.
 */
export async function openTable(data: Uint8Array, fileName: string): Promise<Cell[][]> {
  if (data.byteLength > MAX_TABLE_BYTES) throw new AiReadError('too-large', fileName)
  const container = (data[0] === 0x50 && data[1] === 0x4b) || (data[0] === 0xd0 && data[1] === 0xcf && data[2] === 0x11 && data[3] === 0xe0)
  try {
    // Dynamic on purpose: SheetJS is its own chunk, fetched only when a workbook or a markup table is added.
    if (container) return chooseSheet((await import('./workbook')).readWorkbook(data))
    const text = decodeText(data)
    if (MARKUP.test(text.slice(0, 4096))) return chooseSheet((await import('./workbook')).readWorkbook(text))
    return parseDelimited(text)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new AiReadError('unreadable-file', fileName)
  }
}

function chooseSheet(sheets: Cell[][][]): Cell[][] {
  return sheets.find((rows) => rows.some(isMovementLike)) ?? sheets[0] ?? []
}

/** A row with a date and an amount in it: what every list of movements has. */
export function isMovementLike(row: readonly Cell[]): boolean {
  let date = false
  let amount = false
  for (const cell of row) {
    if (!date && looksLikeDate(cell)) date = true
    else if (!amount && looksLikeAmount(cell)) amount = true
  }
  return date && amount
}
