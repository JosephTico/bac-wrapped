import { TABLE_LIMITS, type TableSample } from '../../ai/table'
import { plain } from '../fees'
import { type Cell, cellText, isBlank, looksLikeAmount, looksLikeDate } from './cells'
import { maskCell, seededRandom } from './mask'
import { isMovementLike } from './open'

/** What the sample sends, below the endpoint's caps (`TABLE_LIMITS`). */
export const SAMPLE_LIMITS = { headRows: 20, tailRows: 8, examples: 40, charsPerCell: 120, chars: 30_000 } as const

/**
 * A description's shape: upper case without accents, with digits, masked
 * runs and punctuation gone, cut to its first two words. `SINPE MOVIL 8888
 * Pizza` and `SINPE MOVIL Almuerzo` share `SINPE MOVIL`; every merchant is its
 * own shape. Rows of one shape get the kind the AI gave its example.
 */
export function descriptionShape(description: string): string {
  return plain(description)
    .replace(/[^A-Z\s]+/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 1)
    .slice(0, 2)
    .join(' ')
}

/** What the device can tell of a list before any structure: where movements seem to be, and which column describes them. */
export interface Layout {
  /** Rows with a date and an amount. */
  movementRows: number[]
  /** The column with the most distinct texts in those rows. */
  descriptionColumn: number | undefined
  /** Columns most of whose cells in those rows are numbers, dates aside. */
  amountColumns: Set<number>
  /**
   * The row right above the first movement when it is all text: the header,
   * as far as the device can tell. Used to recognise a second file of the same layout.
   */
  headerRow: number | undefined
}

export function guessLayout(rows: readonly Cell[][]): Layout {
  const movementRows = rows.flatMap((row, index) => (isMovementLike(row) ? [index] : []))
  const width = Math.max(0, ...movementRows.map((index) => rows[index].length))
  const texts = Array.from({ length: width }, () => new Set<string>())
  const numbers = new Array<number>(width).fill(0)
  const filled = new Array<number>(width).fill(0)
  for (const index of movementRows) {
    rows[index].forEach((cell, column) => {
      if (isBlank(cell)) return
      filled[column]++
      if (looksLikeDate(cell)) return
      if (looksLikeAmount(cell)) numbers[column]++
      else if (/\p{L}{3}/u.test(cellText(cell))) texts[column].add(cellText(cell))
    })
  }
  let descriptionColumn: number | undefined
  texts.forEach((distinct, column) => {
    if (distinct.size > 0 && (descriptionColumn === undefined || distinct.size > texts[descriptionColumn].size)) descriptionColumn = column
  })
  const amountColumns = new Set<number>()
  numbers.forEach((count, column) => {
    if (count > 0 && count >= filled[column] / 2) amountColumns.add(column)
  })
  const above = movementRows.length > 0 ? rows[movementRows[0] - 1] : undefined
  const headerRow = above && above.filter((cell) => !isBlank(cell)).length >= 2 && above.every((cell) => isBlank(cell) || !/\d/.test(cellText(cell))) ? movementRows[0] - 1 : undefined
  return { movementRows, descriptionColumn, amountColumns, headerRow }
}

/** The sample and, for each example, the sheet row it was taken from. */
export interface BuiltSample {
  sample: TableSample
  exampleRows: number[]
}

/**
 * The masked sample of a list (contract decision 1): the first rows, the last
 * rows, and one row per description shape, the most frequent shapes first.
 * Every cell is masked (`maskCell`); a cell is cut to `charsPerCell` and a row
 * to the endpoint's column cap. Examples are dropped from the end while the
 * sample is over `SAMPLE_LIMITS.chars`.
 */
export function buildSample(rows: readonly Cell[][], layout: Layout, seed: number): BuiltSample {
  const random = seededRandom(seed)
  const mask = (row: readonly Cell[]) =>
    row.slice(0, TABLE_LIMITS.columns).map((cell, column) => maskCell(cell, layout.amountColumns.has(column), random).slice(0, SAMPLE_LIMITS.charsPerCell))

  const headCount = Math.min(rows.length, SAMPLE_LIMITS.headRows)
  const tailStart = Math.max(headCount, rows.length - SAMPLE_LIMITS.tailRows)
  const head = rows.slice(0, headCount).map(mask)
  const tail = rows.slice(tailStart).map(mask)

  const firstOfShape = new Map<string, { row: number; count: number }>()
  if (layout.descriptionColumn !== undefined) {
    for (const index of layout.movementRows) {
      const shape = descriptionShape(cellText(rows[index][layout.descriptionColumn]))
      const seen = firstOfShape.get(shape)
      if (seen) seen.count++
      else firstOfShape.set(shape, { row: index, count: 1 })
    }
  }
  const exampleRows = [...firstOfShape.values()]
    .sort((a, b) => b.count - a.count || a.row - b.row)
    .slice(0, SAMPLE_LIMITS.examples)
    .map(({ row }) => row)
  const examples = exampleRows.map((index) => mask(rows[index]))

  const size = (part: string[][]) => part.reduce((sum, row) => sum + row.reduce((cells, cell) => cells + cell.length, 0), 0)
  const fixed = size(head) + size(tail)
  let total = fixed + size(examples)
  while (examples.length > 0 && total > SAMPLE_LIMITS.chars) {
    total -= size([examples.pop() ?? []])
    exampleRows.pop()
  }
  return { sample: { head, tail, rows: rows.length, examples }, exampleRows }
}
