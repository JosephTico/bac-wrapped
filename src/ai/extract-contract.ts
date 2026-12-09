/**
 * Wire contract of `POST /api/extract`, shared by the Worker and the client:
 * the request, the answer (the schema the model fills, as TypeScript types),
 * the limits and the error codes.
 */

export const EXTRACT_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const
export type ExtractImageMime = (typeof EXTRACT_IMAGE_MIMES)[number]

/** Masked layout text, one string per page; or page images, base64 without a `data:` prefix. */
export type ExtractInput =
  | { kind: 'text'; pages: string[] }
  | { kind: 'images'; images: { mime: ExtractImageMime; data: string }[] }

/** Which model of the pair reads first. The device asks for `second` only when its checks fail. */
export type ExtractReading = 'first' | 'second'

export type ExtractRequest = ExtractInput & { reading: ExtractReading }

/**
 * Hard caps. The largest real sample (an 18-page card statement with 205
 * movements) is 85 289 characters of masked text, 10 802 at most on one page;
 * an 11-page statement rendered at 150 dpi is 1.9 MB of images, 483 KB at most
 * for one page. The caps leave about twice that.
 */
export const EXTRACT_LIMITS = {
  pages: 40,
  charsPerPage: 20_000,
  chars: 200_000,
  images: 20,
  bytesPerImage: 1_500_000,
  imageBytes: 10_000_000,
} as const

export const EXTRACT_KINDS = [
  'purchase',
  'refund',
  'card-payment',
  'points-redemption',
  'interest',
  'fee',
  'tax',
  'sinpe-movil',
  'transfer',
  'payroll',
  'cash-withdrawal',
  'other',
] as const
export type ExtractedKind = (typeof EXTRACT_KINDS)[number]

export const STATEMENT_KINDS = ['credit-card', 'bank-account', 'other'] as const
export type ExtractedStatementKind = (typeof STATEMENT_KINDS)[number]

export interface ExtractedBalance {
  account_last_digits: string | null
  currency: 'CRC' | 'USD'
  opening_balance: number | null
  closing_balance: number | null
  total_out: number | null
  total_in: number | null
}

export interface ExtractedRow {
  /** ISO `YYYY-MM-DD`, a real calendar date. */
  date: string
  /** Finite and positive. */
  amount: number
  currency: 'CRC' | 'USD'
  direction: 'out' | 'in'
  kind: ExtractedKind
  description: string
  counterparty: string | null
  memo: string | null
  card_last_digits: string | null
  place: string | null
  account_last_digits: string | null
}

export interface ExtractedStatement {
  bank_name: string
  statement_kind: ExtractedStatementKind
  period_start: string | null
  period_end: string
  holder: string | null
  balances: ExtractedBalance[]
  rows: ExtractedRow[]
}

/** What `/api/extract` answers, after the Worker has checked the model's answer again. */
export interface Extraction {
  statements: ExtractedStatement[]
  /** The model that answered: the one asked for, or the other of the pair after a provider error. */
  reading: ExtractReading
  /** True when the full answer hit the length limit and the compact retry answered (counterparty is then often empty). */
  compact: boolean
  /** Rows and balances the Worker dropped because they broke the schema's rules; any of these is a failed check. */
  dropped: { rows: number; balances: number; statements: number }
}

/** Error codes of `/api/extract`, beyond the ones every route shares. */
export type ExtractErrorCode = 'too-large' | 'too-many-pages' | 'too-long' | 'not-a-statement'
