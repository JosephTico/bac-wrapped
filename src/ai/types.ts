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

/** How the narrative should sound. */
export type Tone = 'hype' | 'roast'

/**
 * The anonymous summary the narrative is written from: aggregates and
 * merchant names only. Every figure the model may quote is in here.
 */
export interface Digest {
  year: number
  months: number
  totals: { purchases: number; merchants: number; spentCrc: number; averageTicketCrc: number; activeDays: number }
  topMerchants: { name: string; category: CategoryId; count: number; spentCrc: number }[]
  mostVisited: { name: string; count: number }[]
  categories: { id: CategoryId; label: string; count: number; share: number }[]
  /** `merchants`: up to three display names by spend. `abroad`: that month's trip as text, e.g. `Madrid, España`. */
  monthly: {
    month: string
    spentCrc: number
    topMerchant: string | null
    topCategory: CategoryId | null
    merchants: string[]
    abroad: string | null
  }[]
  busiestWeekday: number | null
  weekendShare: number | null
  paydayMultiplier: number | null
  biggestPurchase: { merchant: string; amountCrc: number; month: string } | null
  bigNight: { places: string[]; spentCrc: number } | null
  subscriptions: string[]
  travel: { city: string | null; country: string }[]
  sinpe: { sent: number; received: number; blankShare: number; memos: string[] } | null
  /** `raise`: net pay rose during the year. `withheldShare`: estimated share of gross pay withheld, 0–1. */
  salary: { paydays: number; raise: boolean; withheldShare: number | null } | null
}

/** `POST /api/narrate`. */
export interface NarrateRequest {
  digest: Digest
  tone: Tone
}

export interface NarrateResponse {
  narrative: Narrative
}

/** Body of every non-2xx response from `/api/*`. */
export interface ApiError {
  error: 'bad-request' | 'rate-limited' | 'upstream' | 'unavailable'
}
