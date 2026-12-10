import { TABLE_LIMITS } from './table-contract'
import type { TableReading, TableSample, TableStructure } from './table-contract'
import type { ApiError } from './types'

export { DATE_ORDERS, TABLE_LIMITS, TABLE_PRODUCTS } from './table-contract'
export type {
  DateOrder,
  TableAmount,
  TableCurrency,
  TableProduct,
  TableReading,
  TableSample,
  TableStructure,
} from './table-contract'

export interface TableOptions {
  reading?: TableReading
  signal?: AbortSignal
}

/** What the page can word when a list's structure cannot be read with AI. */
export type TableFailure = 'not-a-list' | 'too-large' | 'rate-limited' | 'unavailable'

export class TableError extends Error {
  readonly code: TableFailure

  constructor(code: TableFailure) {
    super(`List structure could not be read with AI: ${code}`)
    this.name = 'TableError'
    this.code = code
  }
}

const SERVER_CODES: Partial<Record<ApiError['error'], TableFailure>> = {
  'not-a-list': 'not-a-list',
  'too-large': 'too-large',
  'rate-limited': 'rate-limited',
}

/**
 * Asks `/api/table` for the structure of a list from its masked sample.
 * Refuses before sending when the sample is over a limit. No retries: the
 * caller decides about the second reading. An abort rethrows the signal's own error.
 */
export async function readTableStructure(sample: TableSample, options: TableOptions = {}): Promise<TableStructure> {
  checkLimits(sample)
  const body = JSON.stringify({ head: sample.head, tail: sample.tail, rows: sample.rows, examples: sample.examples, reading: options.reading ?? 'first' })
  let response: Response
  try {
    response = await fetch('/api/table', { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: options.signal })
  } catch (error) {
    if (options.signal?.aborted) throw options.signal.reason ?? error
    throw new TableError('unavailable')
  }
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as Partial<ApiError> | null
    const code = payload?.error ? SERVER_CODES[payload.error] : response.status === 429 ? 'rate-limited' : undefined
    throw new TableError(code ?? 'unavailable')
  }
  try {
    return ((await response.json()) as { structure: TableStructure }).structure
  } catch (error) {
    if (options.signal?.aborted) throw options.signal.reason ?? error
    throw new TableError('unavailable')
  }
}

function checkLimits(sample: TableSample): void {
  const L = TABLE_LIMITS
  if (sample.head.length > L.headRows || sample.tail.length > L.tailRows || sample.examples.length > L.examples) throw new TableError('too-large')
  let chars = 0
  for (const row of [...sample.head, ...sample.tail, ...sample.examples]) {
    if (row.length > L.columns) throw new TableError('too-large')
    for (const cell of row) {
      if (cell.length > L.charsPerCell) throw new TableError('too-large')
      chars += cell.length
    }
  }
  if (chars > L.chars) throw new TableError('too-large')
}
