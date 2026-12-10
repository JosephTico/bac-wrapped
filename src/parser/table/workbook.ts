/**
 * Spreadsheets through SheetJS: `.xlsx`, `.xlsm`, `.ods`, the old binary
 * `.xls`, and HTML or XML tables saved under an `.xls` name. Loaded with a
 * dynamic import only when such a file is added, so it is a chunk of its own.
 */
import { read, SSF, type CellObject, type WorkSheet } from 'xlsx'
import { isoDate } from '../text'
import type { Cell } from './cells'

/**
 * Every sheet of a workbook as rows of cells. A binary workbook keeps numbers
 * as numbers and gives date cells as ISO dates; an HTML or XML table (passed as
 * text) keeps every cell as printed, so `1.234,56` is not read as a number in
 * the wrong locale.
 */
export function readWorkbook(data: Uint8Array | string): Cell[][][] {
  const book = typeof data === 'string' ? read(data, { type: 'string', raw: true, dense: true }) : read(data, { type: 'array', dense: true, cellNF: true })
  return book.SheetNames.map((name) => sheetRows(book.Sheets[name]))
}

function sheetRows(sheet: WorkSheet): Cell[][] {
  const rows: Cell[][] = []
  for (const row of sheet['!data'] ?? []) rows.push(Array.from(row ?? [], cellValue))
  while (rows.length > 0 && rows[rows.length - 1].every((cell) => cell === '')) rows.pop()
  return rows
}

function cellValue(cell: CellObject | undefined): Cell {
  if (!cell || cell.v === undefined || cell.v === null) return ''
  switch (cell.t) {
    case 'n': {
      const value = cell.v as number
      if (typeof cell.z === 'string' && SSF.is_date(cell.z)) {
        const date = SSF.parse_date_code(value) as { y: number; m: number; d: number }
        return isoDate(date.y, date.m, date.d)
      }
      return value
    }
    case 'd': {
      const date = cell.v as Date
      return isoDate(date.getFullYear(), date.getMonth() + 1, date.getDate())
    }
    case 'b':
      return cell.v ? 'TRUE' : 'FALSE'
    case 's':
      return String(cell.v).replace(/\s+/g, ' ').trim()
    default:
      return ''
  }
}
