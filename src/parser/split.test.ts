import { describe, expect, test } from 'vitest'
import type { ParsedStatement } from '../domain/types'
import { bcrAccountStatement } from './bcr.fixtures'
import { bnAccountStatement } from './bn.fixtures'
import { credisimanCardStatement } from './credisiman.fixtures'
import { davibankCardStatement } from './davibank.fixtures'
import { daviviendaStatement } from './davivienda.fixtures'
import type { TextLine } from './extract'
import { bankNewGeneration, bankOldGeneration, cardNewGeneration, cardOldGeneration } from './fixtures'
import { failedControls, readStatementLines } from './index'
import { promericaCardStatement } from './promerica.fixtures'
import { FORMATS } from './registry'
import { splitStatements } from './split'

const FIXTURES: [string, TextLine[]][] = [
  ['bac', bankOldGeneration],
  ['bac', bankNewGeneration],
  ['bac', cardNewGeneration],
  ['bac', cardOldGeneration],
  ['bcr', bcrAccountStatement],
  ['promerica', promericaCardStatement],
  ['davibank', davibankCardStatement('DAVIbank (Costa Rica) S.A.')],
  ['davivienda', daviviendaStatement(1)],
  ['bn', bnAccountStatement],
  ['credisiman', credisimanCardStatement],
]

/** Files merged in order, their pages renumbered one after the other, as `qpdf --empty --pages` does. */
function merge(...files: TextLine[][]): TextLine[] {
  const merged: TextLine[] = []
  let offset = 0
  for (const lines of files) {
    merged.push(...lines.map((line) => ({ ...line, page: line.page + offset })))
    offset += Math.max(0, ...lines.map((line) => line.page))
  }
  return merged
}

/** A page of its own: an advertisement, a cover sheet, or the tail of a statement. */
function page(...texts: string[]): TextLine[] {
  return texts.map((text, index) => ({ page: 1, y: 700 - index * 11, text, items: [{ text, x: 40, width: text.length * 4.4 }] }))
}

const AD = page('¡Viajá con tu tarjeta!', 'Promoción válida hasta agosto de 2027.')
const TAIL = page('05/03/2027 SUPERMERCADO DEMO 12,500.00', '06/03/2027 FARMACIA DEMO 3,200.00', '07/03/2027 GASOLINERA DEMO 25,000.00', '08/03/2027 CAFE DEMO 1,800.00')

const strip = (statements: ParsedStatement[]) => statements.map(({ mergedFile: _merged, ...statement }) => statement)

describe('first pages', () => {
  test.each(FIXTURES)("%s: the fixture's first page is its own format's first page, and no other page is any format's", (bank, lines) => {
    const pages = [...new Set(lines.map((line) => line.page))]
    for (const number of pages) {
      const claims = FORMATS.filter((format) => format.firstPage(lines.filter((line) => line.page === number))).map((format) => format.bank)
      expect(claims, `page ${number}`).toEqual(number === 1 ? [bank] : [])
    }
  })

  test('a file with one statement is not split', () => {
    for (const [, lines] of FIXTURES) expect(splitStatements(lines, FORMATS)).toBeNull()
  })
})

describe('merged PDFs', () => {
  test('every part reads as the file it came from, across banks', () => {
    const files = [credisimanCardStatement, promericaCardStatement, davibankCardStatement('DAVIbank (Costa Rica) S.A.'), bankOldGeneration]
    const merged = readStatementLines(merge(...files), 'merged.pdf')
    expect(strip(merged)).toEqual(files.flatMap((lines) => readStatementLines(lines, 'merged.pdf')))
    expect(merged.every((statement) => statement.mergedFile?.parts === 4 && statement.mergedFile.unread === 0)).toBe(true)
  })

  test('two BAC card statements and an account statement merged in one file read as their own files', () => {
    const files = [cardNewGeneration, cardOldGeneration, bankNewGeneration]
    const merged = readStatementLines(merge(...files), 'merged.pdf')
    expect(strip(merged)).toEqual(files.flatMap((lines) => readStatementLines(lines, 'merged.pdf')))
    expect(merged[0].mergedFile).toEqual({ parts: 3, unread: 0 })
  })

  test('a cover sheet and an advertisement between statements are passed over', () => {
    const merged = readStatementLines(merge(AD, credisimanCardStatement, AD, bnAccountStatement), 'merged.pdf')
    expect(strip(merged)).toEqual([...readStatementLines(credisimanCardStatement, 'merged.pdf'), ...readStatementLines(bnAccountStatement, 'merged.pdf')])
    expect(merged[0].mergedFile).toEqual({ parts: 2, unread: 0 })
  })

  test('a file that starts in the middle of a statement reports that part as unread, and the statement after it is not reconciled', () => {
    const merged = readStatementLines(merge(TAIL, credisimanCardStatement, bcrAccountStatement), 'merged.pdf')
    expect(merged.map((statement) => statement.bank)).toEqual(['credisiman', 'bcr'])
    expect(merged[0].mergedFile).toEqual({ parts: 3, unread: 1 })
    expect(merged.map((statement) => failedControls(statement).map((control) => `${control.label} ${control.actual}`))).toEqual([['pages 1'], []])
  })

  test('a part no format reads is counted, and the others are kept', () => {
    const broken = credisimanCardStatement.filter((line) => !line.text.startsWith('MOVIMIENTOS DE LA TARJETA'))
    const merged = readStatementLines(merge(promericaCardStatement, broken), 'merged.pdf')
    expect(merged.map((statement) => statement.bank)).toEqual(['promerica'])
    expect(merged[0].mergedFile).toEqual({ parts: 2, unread: 1 })
  })

  test('the same statement twice gives two equal statements, for the merge to drop', () => {
    const merged = readStatementLines(merge(credisimanCardStatement, credisimanCardStatement), 'merged.pdf')
    expect(strip(merged)).toEqual([...readStatementLines(credisimanCardStatement, 'merged.pdf'), ...readStatementLines(credisimanCardStatement, 'merged.pdf')])
  })

  test('a statement whose pages were swapped reports its stray page as an unread part and is not reconciled', () => {
    const [first, second] = [1, 2].map((number) => credisimanCardStatement.filter((line) => line.page === number))
    const merged = readStatementLines(merge(second, first, bnAccountStatement), 'merged.pdf')
    expect(merged.map((statement) => statement.bank)).toEqual(['credisiman', 'bn'])
    expect(merged[0].mergedFile).toEqual({ parts: 3, unread: 1 })
    expect(merged.map((statement) => failedControls(statement).map((control) => control.label))).toEqual([['pages'], []])
  })
})
