/** The parts of a `TextLine` (`../extract`) the layout needs; kept structural so the lab harness can import this file without pdf.js. */
export interface LayoutLine {
  page: number
  items: readonly { text: string; x: number }[]
}

/** PDF points per character column: 600-point pages become about 140 columns. */
const POINTS_PER_COLUMN = 4.2

/**
 * Layout-preserving plain text, one string per page: each item starts at the
 * character column its x position maps to, so a model can still tell a debit
 * column from a credit column.
 */
export function layoutPages(lines: readonly LayoutLine[]): string[] {
  const pages: string[][] = []
  for (const line of lines) {
    let row = ''
    for (const item of line.items) {
      const column = Math.round(item.x / POINTS_PER_COLUMN)
      row += row.length < column ? ' '.repeat(column - row.length) : row.length > 0 ? ' ' : ''
      row += item.text
    }
    ;(pages[line.page - 1] ??= []).push(row.trimEnd())
  }
  return Array.from(pages, (rows) => dropCommonIndent(rows ?? []).join('\n'))
}

function dropCommonIndent(rows: string[]): string[] {
  const indent = Math.min(...rows.filter((row) => row.trim()).map((row) => row.length - row.trimStart().length))
  return Number.isFinite(indent) && indent > 0 ? rows.map((row) => row.slice(indent)) : rows
}

const DATE_LIKE = /^(?:\d{4}-\d{2}-\d{2}|\d{2}-\d{2}-\d{4})$/

export interface Masked {
  text: string
  /** How many identifiers were replaced. */
  replacements: number
}

/**
 * Masks what identifies a person or an account before a text leaves the
 * device: e-mail addresses, IBANs, card, account, identity and reference
 * numbers (eight or more digits; the last four stay, as `···1234`) and phone
 * numbers. Names, amounts, merchants and memos are kept.
 */
export function maskIdentifiers(input: string): Masked {
  let replacements = 0
  const keepLast4 = (match: string) => {
    replacements++
    return `···${match.replace(/\D/g, '').slice(-4)}`
  }
  let text = input.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, () => {
    replacements++
    return '[email]'
  })
  // IBAN, with or without spaces.
  text = text.replace(/\bCR ?\d{2}(?:[ -]?\d){16,20}\b/gi, keepLast4)
  // Card numbers the bank already masks in part (`4111-22XX-XXXX-1234`, `************1234`).
  text = text.replace(/(?<![\w])[\dXx*•]{4}[ -]?[\dXx*•]{2,6}[ -]?[\dXx*•]{0,6}[ -]?[Xx*•][\dXx*•]*\d{4}\b/g, keepLast4)
  // Phone numbers written as two groups of four (`8888 8888`, `+506 2222-3333`).
  text = text.replace(/(?<![\d.,])(?:\+?506[ -]?)?[2-8]\d{3}[ -]\d{4}(?![\d]|[.,]\d)/g, () => {
    replacements++
    return '[phone]'
  })
  // Account, card, identity and reference numbers: eight or more digits, single dashes allowed.
  text = text.replace(/(?<![\d.,])\d(?:-?\d){7,}(?![\d]|[.,]\d)/g, (match) => (DATE_LIKE.test(match) ? match : keepLast4(match)))
  return { text, replacements }
}
