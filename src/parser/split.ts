import type { TextLine } from './extract'
import type { StatementFormat } from './format'

/** One statement's pages out of a PDF in which several were merged. */
export interface PdfPart {
  /** The part's lines, pages renumbered from 1 as in a file of its own. */
  lines: TextLine[]
  /** The pages it spans in the merged file, 1-based and inclusive. */
  from: number
  to: number
  /** The format whose first page opens the part; unset for pages before the file's first statement. */
  format?: StatementFormat
}

/**
 * Splits a PDF at every page that is the first page of a statement of one of
 * `formats`. A part runs to the page before the next first page, so a blank or
 * advertisement page between statements travels with the statement before it.
 * Pages before the first statement form a part of their own, without format.
 * Returns null when the file holds one statement that starts on page 1, or
 * none that a format recognises: it is read whole, as it always was.
 */
export function splitStatements(lines: readonly TextLine[], formats: readonly StatementFormat[]): PdfPart[] | null {
  const pages = new Map<number, TextLine[]>()
  for (const line of lines) {
    const page = pages.get(line.page)
    if (page) page.push(line)
    else pages.set(line.page, [line])
  }
  const starts: { page: number; format: StatementFormat }[] = []
  for (const [page, pageLines] of pages) {
    const format = formats.find((candidate) => candidate.firstPage(pageLines))
    if (format) starts.push({ page, format })
  }
  if (starts.length === 0 || (starts.length === 1 && starts[0].page === 1)) return null

  const last = Math.max(...pages.keys())
  const part = (from: number, to: number, format?: StatementFormat): PdfPart => ({
    lines: lines.filter((line) => line.page >= from && line.page <= to).map((line) => ({ ...line, page: line.page - from + 1 })),
    from,
    to,
    ...(format ? { format } : {}),
  })
  const parts = starts[0].page > 1 ? [part(1, starts[0].page - 1)] : []
  starts.forEach(({ page, format }, index) => parts.push(part(page, (starts[index + 1]?.page ?? last + 1) - 1, format)))
  return parts
}

/** A movement row: a date (`05/03/2027`, `5-MAR-27`, `05-03`) and an amount (`1,234.56`, `1 234,56`) on one line. */
const DATE = /(?:^|\s)\d{1,2}[/-](?:\d{1,2}|[A-Za-z]{3})(?:[/-]\d{2,4})?(?=\s|$)/
const AMOUNT = /\d[\d,. ]*[.,]\d{2}-?(?=\s|$)/
/** Rows that make pages part of a statement rather than a cover sheet or an advertisement. */
const MIN_MOVEMENTS = 3

/**
 * True when pages that open no statement still hold movements: the tail of a
 * statement whose first page is missing or out of order. Such a part counts as
 * unread; a cover sheet or an advertisement is passed over.
 */
export function holdsMovements(lines: readonly TextLine[]): boolean {
  let rows = 0
  for (const line of lines) if (DATE.test(line.text) && AMOUNT.test(line.text) && ++rows >= MIN_MOVEMENTS) return true
  return false
}
