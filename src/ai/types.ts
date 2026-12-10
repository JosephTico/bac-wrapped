import type { ExtractErrorCode } from './extract-contract'
import type { TableErrorCode } from './table-contract'
/**
 * Wire contract between the browser and the Worker's `/api/*` routes.
 * Imported by both sides. Nothing here may carry a holder name, an account
 * or card number, an IBAN or a statement reference.
 */

import type { CategoryId, MerchantInfo, Narrative } from '../insights/types'

/** One merchant to classify, as the statements print it. */
export interface MerchantQuery {
  /** Normalised merchant key from the insights engine. Echoed back in `MerchantInfo.key`. */
  key: string
  /** Up to three distinct raw descriptors seen for this key, e.g. `DLC*UBER RIDES`. */
  descriptors: string[]
  /** The `Lugar` column seen most often for this key, as printed. */
  place: string | null
  /** Currencies the merchant charged in. */
  currencies: ('CRC' | 'USD')[]
}

/** `POST /api/enrich`. At most `MAX_MERCHANTS_PER_REQUEST` merchants. */
export interface EnrichRequest {
  merchants: MerchantQuery[]
}

export interface EnrichResponse {
  merchants: MerchantInfo[]
}

/** Merchants per `/api/enrich` call. Batches of 60 sometimes came back as malformed JSON; 30 never did. */
export const MAX_MERCHANTS_PER_REQUEST = 30

/**
 * How many transactions, as a band: an exact count never leaves the device.
 * `1000+` means more than a thousand.
 */
export const COUNT_BANDS = ['0', '1', '2-5', '6-20', '21-50', '51-100', '101-200', '201-500', '501-1000', '1000+'] as const

export type CountBand = (typeof COUNT_BANDS)[number]

/**
 * The anonymous summary the narrative is written from. It holds no amount of
 * money and no exact count of transactions: sizes are shares (fractions of 1
 * rounded to the whole percent), ratios (one decimal) and `CountBand`s.
 * Besides those it carries merchant names, category labels, the places of
 * trips and SINPE notes. Never a person's name, an account, a card or a
 * reference.
 */
export interface Digest {
  year: number
  /** Calendar months covered. */
  months: number
  totals: {
    purchases: CountBand
    merchants: CountBand
    /** Share of the covered days with at least one card purchase. */
    activeDayShare: number
  }
  /** By spend, largest first. `spendShare` is the share of the year's card spend. */
  topMerchants: { name: string; category: CategoryId; visits: CountBand; spendShare: number }[]
  /** By number of purchases, largest first. */
  mostVisited: { name: string; visits: CountBand }[]
  categories: { id: CategoryId; label: string; purchases: CountBand; spendShare: number }[]
  /** `merchants`: up to three display names by spend. `abroad`: that month's trip as text, e.g. `Madrid, España`. */
  monthly: {
    month: string
    spendShare: number
    topMerchant: string | null
    topCategory: CategoryId | null
    merchants: string[]
    abroad: string | null
  }[]
  /** `YYYY-MM` of the months with the highest and lowest spend, among those in `monthly`. */
  peakMonth: string | null
  quietestMonth: string | null
  /** `shares`: share of purchases per weekday, Monday first. `busiest`: 0 = Monday … 6 = Sunday. */
  weekdays: { shares: number[]; busiest: number; weekendShare: number } | null
  /** How many times more is spent in the days after payday than on other days. */
  paydayMultiplier: number | null
  biggestPurchase: { merchant: string; spendShare: number; month: string } | null
  /** The costliest outing: its stops, and how many times a usual outing it cost. */
  bigNight: { places: string[]; multiple: number } | null
  subscriptions: string[]
  travel: { city: string | null; country: string }[]
  sinpe: { sent: CountBand; received: CountBand; blankShare: number; memos: string[] } | null
  /** `raise.percent`: whole percent net pay rose from `raise.month`. `withheldShare`: estimated share of gross pay withheld. */
  salary: { paydays: CountBand; raise: { month: string; percent: number } | null; withheldShare: number | null } | null
}

/** `POST /api/narrate`. */
export interface NarrateRequest {
  digest: Digest
}

export interface NarrateResponse {
  narrative: Narrative
}

/** Body of every non-2xx response from `/api/*`. */
export interface ApiError {
  error: 'bad-request' | 'rate-limited' | 'upstream' | 'unavailable' | ExtractErrorCode | TableErrorCode
}
