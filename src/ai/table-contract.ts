/**
 * Wire contract of `POST /api/table`, shared by the Worker and the client: the
 * sample a device sends, the structure it gets back, the limits and the error
 * codes. Rows and columns are 0-based positions in the sheet as the device
 * numbers it, so the device never has to guess what the model meant.
 */
import type { ExtractedKind, ExtractReading } from './extract-contract'

/**
 * What the device sends of one sheet, masked (contract decision 2). Cells are
 * text as displayed; real date cells as `YYYY-MM-DD`.
 */
export interface TableSample {
  /** Sheet rows 0 … head.length - 1. */
  head: string[][]
  /** The last rows of the sheet: tail[i] is row `rows - tail.length + i`. Empty when `head` holds the whole sheet. */
  tail: string[][]
  /** How many rows the sheet has. */
  rows: number
  /** One whole row per distinct shape of description, in any order. */
  examples: string[][]
}

/** Which model of the pair reads first. The device asks for `second` only when its checks fail. */
export type TableReading = ExtractReading

export type TableRequest = TableSample & { reading: TableReading }

/**
 * Hard caps. A bank export has 5 to 15 columns and a title block of up to about
 * ten lines; the device sends at most 20 head rows, 8 tail rows and 40 examples
 * with cells cut to 120 characters, about 10 000 characters in all. The caps
 * leave room over that and keep a call at a few thousand tokens.
 */
export const TABLE_LIMITS = {
  headRows: 30,
  tailRows: 10,
  examples: 40,
  columns: 40,
  charsPerCell: 200,
  /** Every cell of head, tail and examples together. */
  chars: 40_000,
  /** The largest sheet the row numbers may describe. */
  rows: 10_000_000,
} as const

export const TABLE_PRODUCTS = ['credit-card', 'bank-account'] as const
export type TableProduct = (typeof TABLE_PRODUCTS)[number]

export const DATE_ORDERS = ['dmy', 'mdy', 'ymd'] as const
export type DateOrder = (typeof DATE_ORDERS)[number]

export type TableCurrency = 'CRC' | 'USD'

/**
 * Where a movement's amount is. `out` is money leaving an account or a card's
 * debt growing; `in` the opposite. A file with a colones and a dollars column
 * has one entry per currency; a row's movement is the entry whose cell is not empty.
 */
export type TableAmount = (
  | { kind: 'signed'; column: number; positive: 'out' | 'in' }
  | { kind: 'split'; out_column: number; in_column: number }
  /** An amount with no sign whose direction a code column gives (`D`/`C`, `Débito`/`Crédito`). */
  | { kind: 'unsigned'; column: number; direction_column: number; out_codes: string[]; in_codes: string[] }
) & {
  /** The currency of this entry's column; null when it comes from the currency column or the file. */
  currency: TableCurrency | null
}

/** What `/api/table` answers, after the Worker has checked the model's answer again. Always a list of transactions. */
export interface TableStructure {
  /** Header rows (0, 1 or 2 of them), ascending; empty when the sheet has none. */
  header_rows: number[]
  /** The first movement. */
  first_data_row: number
  /** The last movement; every later row is a footer (totals, notes). */
  last_data_row: number
  date_column: number
  date_order: DateOrder
  /** Joined with a space in this order. */
  description_columns: number[]
  /** One entry, or one per currency column. */
  amounts: TableAmount[]
  decimal_mark: '.' | ','
  /** Null when amounts print no thousands mark. */
  thousands_mark: '.' | ',' | ' ' | null
  currency_column: number | null
  /** Codes the currency column prints, as printed (`COL`, `$`). */
  currency_codes: { code: string; currency: TableCurrency }[]
  /** The file's one currency; also the one for a row whose currency cell is empty. Null when every amount is covered by a column. */
  file_currency: TableCurrency | null
  balance_column: number | null
  reference_column: number | null
  /** A column that names the kind of movement, by a code or a word. */
  kind_column: number | null
  /** Codes of the kind column seen in the sample, as printed, with their kind. */
  kind_codes: { code: string; kind: ExtractedKind }[]
  /** The last digits of the card per row, in card lists with several cards. */
  card_column: number | null
  product: TableProduct
  /** As printed in the file, else null. */
  bank_name: string | null
  /** The account's or card's last four digits when the file prints them, else null. */
  account_last_digits: string | null
  /** The kind of each example row, same order and length as `examples`; null when the model gave none. */
  example_kinds: (ExtractedKind | null)[]
  /** The model that answered. */
  reading: TableReading
}

/** Error codes of `/api/table`, beyond the ones every route shares (`too-large` is shared with `/api/extract`). */
export type TableErrorCode = 'too-large' | 'not-a-list'
