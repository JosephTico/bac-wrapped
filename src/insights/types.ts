/**
 * Shared contract between the insights engine, the AI layer and the stories.
 * `buildWrapped()` produces one `WrappedData`; every story renders from it.
 *
 * Every number is computed locally from the statements. The AI layer only
 * names and classifies merchants (`MerchantInfo`) and writes copy
 * (`Narrative`); it never supplies a figure.
 *
 * A section is `null` when the loaded statements cannot support it (for
 * example `sinpe` with only credit card statements). Stories check for null
 * to decide whether they appear at all.
 */

import type { CardBrand, Currency } from '../domain/types'
import type { StoryId } from '../stories/ids'

export interface Money {
  amount: number
  currency: Currency
}

/** An amount split by the currency it was charged in, plus one comparable figure. */
export interface DualMoney {
  crc: number
  usd: number
  /** `crc + usd * crcPerUsd`. The only field to rank or chart by. */
  totalCrc: number
}

export const CATEGORY_IDS = [
  /** Sit-down and fast food. */
  'restaurants',
  /** Bars, clubs, liquor stores, festivals' bars. */
  'bars',
  /** Coffee shops, bakeries, ice cream. */
  'cafes',
  /** Uber Eats, DiDi Food, Rappi. */
  'delivery',
  /** Supermarkets and wholesale clubs. */
  'groceries',
  /** Convenience stores and minisupers. */
  'convenience',
  /** Ride hailing, buses, trains, tolls, parking. */
  'transport',
  'fuel',
  /** Airlines, hotels, travel agencies, car rental. */
  'travel',
  /** Video, music, app stores and other consumer subscriptions. */
  'streaming',
  /** Developer tools, AI, hosting, domains, SaaS. */
  'software',
  /** Clothing, electronics, marketplaces, department stores. */
  'shopping',
  /** Hardware stores, furniture, home improvement. */
  'home',
  /** Pharmacies, clinics, insurance, labs. */
  'health',
  /** Gyms, sports clubs, sporting goods. */
  'fitness',
  /** Concerts, cinema, games, events. */
  'entertainment',
  /** Electricity, water, internet, mobile plans, municipal bills. */
  'utilities',
  'education',
  'pets',
  'other',
] as const

export type CategoryId = (typeof CATEGORY_IDS)[number]

/** 0 = Monday … 6 = Sunday. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6

/**
 * What the AI layer knows about one merchant. The local dictionary produces
 * the same shape as a fallback, so the engine never branches on the source.
 */
export interface MerchantInfo {
  /** The key the merchant was asked about: `MerchantQuery.key`. */
  key: string
  /** Brand as people say it: `Más x Menos`, `Uber`, `La Concha de la Lora`. */
  name: string
  category: CategoryId
  /** True for purchases made on the internet or billed remotely (subscriptions, marketplaces). */
  online: boolean
  /**
   * ISO 3166-1 alpha-2 country where the cardholder physically was, or null
   * when `online` is true or the place cannot be told.
   */
  country: string | null
  /** City where the cardholder physically was, in Spanish, or null. */
  city: string | null
}

export interface Coverage {
  /** First and last transaction dates read, ISO `YYYY-MM-DD`. */
  from: string
  to: string
  /** Distinct calendar months that contain at least one transaction. */
  months: number
  statements: number
  cards: number
  bankAccounts: number
}

export interface Totals {
  /** Every movement read, of any kind. */
  movements: number
  /** Distinct dates with at least one movement. */
  activeDays: number
  /** Card purchases, counted. */
  purchases: number
  /** Distinct merchants with at least one card purchase. */
  merchants: number
  /** Card purchases minus refunds, plus the taxes billed next to them. */
  spent: DualMoney
  /** `spent.totalCrc` divided by the days between `coverage.from` and `coverage.to`. */
  spentPerDayCrc: number
  /** Mean card purchase, in colones-equivalent. */
  averageTicketCrc: number
}

export interface MerchantStat {
  /** Normalised key, stable across spelling variants of the same merchant. */
  key: string
  name: string
  category: CategoryId
  online: boolean
  count: number
  total: DualMoney
  /** Fraction of `totals.spent.totalCrc`, 0–1. */
  share: number
  /** ISO dates of the first and last purchase. */
  first: string
  last: string
  biggest: Money & { date: string }
  /** Weekday with the most purchases at this merchant. */
  favouriteWeekday: Weekday
  /** Distinct calendar months with a purchase. */
  monthsActive: number
}

export interface MerchantsInsight {
  /** Top 10 by `total.totalCrc`. */
  bySpend: MerchantStat[]
  /** Top 5 by `count`. */
  byVisits: MerchantStat[]
}

export interface CategoryStat {
  id: CategoryId
  /** Spanish label: `Bares y fiesta`, `Súper`, `Delivery`. */
  label: string
  count: number
  total: DualMoney
  /** Fraction of `totals.spent.totalCrc`, 0–1. */
  share: number
  /** Display name of the merchant with the highest spend in this category. */
  topMerchant: string
}

export interface MonthStat {
  /** `YYYY-MM`. */
  month: string
  /** Card purchases in the month. */
  count: number
  spent: DualMoney
  /** Display name of the merchant with the highest spend in the month. */
  topMerchant: string | null
  topCategory: CategoryId | null
}

export interface MonthsInsight {
  /** Every calendar month from `coverage.from` to `coverage.to`, in order, gaps included. */
  list: MonthStat[]
  /** `YYYY-MM` of the highest and lowest spend among months with purchases. */
  peak: string
  quietest: string
}

export interface WeekdayInsight {
  /** Always seven entries, Monday first. */
  list: { weekday: Weekday; count: number; spentCrc: number }[]
  /** Weekday with the most purchases. */
  busiest: Weekday
  /** Fraction of purchases made on Saturday or Sunday, 0–1. */
  weekendShare: number
  /**
   * Mean daily card spend in the three days after a payroll credit divided by
   * the mean on every other day. Null without payroll credits or card purchases.
   */
  paydayMultiplier: number | null
}

export interface PurchaseHighlight {
  merchant: string
  category: CategoryId
  date: string
  money: Money
  /** City from the merchant info, when known. */
  city?: string
}

export interface ExtremesInsight {
  biggest: PurchaseHighlight
  smallest: PurchaseHighlight
  /** The calendar day with the highest card spend. */
  busiestDay: { date: string; count: number; spentCrc: number }
  /** Longest run of consecutive days with at least one card purchase. */
  spendingStreak: { days: number; from: string; to: string }
  /** Longest run of consecutive days with no card purchase, inside the coverage. */
  quietStreak: { days: number; from: string; to: string }
}

/** The single date with the highest spend across `restaurants` and `bars`. */
export interface BigNightInsight {
  date: string
  spentCrc: number
  /** Display names in statement order, de-duplicated. At least two. */
  places: string[]
}

export interface Subscription {
  merchant: string
  category: CategoryId
  /** Typical charge per billing. */
  typical: Money
  /** Distinct months billed within the coverage. */
  months: number
  total: DualMoney
}

export interface SubscriptionsInsight {
  list: Subscription[]
  /** Sum of every listed subscription over the coverage. */
  total: DualMoney
  /** Sum of the typical monthly charges, in colones-equivalent. */
  monthlyCrc: number
}

export interface TravelInsight {
  /** Places outside Costa Rica where a card was used in person, by first visit. */
  places: { city: string | null; country: string; count: number; total: DualMoney; first: string }[]
  /** Distinct countries in `places`. */
  countries: number
}

export interface SinpeInsight {
  sent: { count: number; totalCrc: number }
  received: { count: number; totalCrc: number }
  /** The amount sent most often, with how many times. */
  favouriteAmount: { amount: number; count: number } | null
  /** Largest single SINPE Móvil in either direction. */
  biggest: { amount: number; direction: 'out' | 'in'; date: string; detail?: string }
  /**
   * Free-text descriptions people typed, most memorable first: longest and
   * most unusual wins, generic ones (`Transferencia SINP`, own name) dropped.
   * At most 12.
   */
  memos: { detail: string; amount: number; direction: 'out' | 'in'; date: string }[]
  /** Fraction of SINPE Móvil rows that carried no description, 0–1. */
  blankShare: number
}

export interface CashflowInsight {
  /** Bank account money in and out, excluding transfers between the holder's own accounts. */
  in: DualMoney
  out: DualMoney
  /** Payroll credits: how many and how much. Null when none were found. */
  payroll: { count: number; total: DualMoney } | null
  /** Cash withdrawals, counted and summed. */
  withdrawals: { count: number; total: DualMoney }
  /** Payments sent from bank accounts to credit cards. */
  cardPayments: { count: number; total: DualMoney }
}

export interface BankCostsInsight {
  /** Card interest charged, net of reversals. */
  interest: DualMoney
  /** Commissions and other bank charges. */
  fees: DualMoney
  /** Interest earned on bank accounts. */
  interestEarned: DualMoney
}

export interface CardStat {
  accountId: string
  /** Masked label, e.g. `MASTERCARD ···8054`. */
  label: string
  brand?: CardBrand
  loyaltyPlan?: string
  count: number
  total: DualMoney
  /** Fraction of `totals.spent.totalCrc`, 0–1. */
  share: number
  topMerchant: string | null
}

export interface Persona {
  /** Short label for the reveal: `Team delivery`. */
  title: string
  /** One sentence built from the user's own numbers that justifies the label. */
  reason: string
}

export interface Quiz {
  /** `¿En qué se te fue más plata?` */
  question: string
  /** Exactly three, already shuffled. */
  options: { label: string; detail: string }[]
  correctIndex: 0 | 1 | 2
}

/**
 * Copy written by the AI layer from a digest of `WrappedData`. Spanish with
 * Costa Rican voseo. Stories fall back to their built-in copy for anything
 * missing, and the app discards any line that cites a number absent from the
 * digest.
 */
export interface Narrative {
  persona: Persona
  /** One teaser line per story, shown before that story's reveal. */
  teasers: Partial<Record<StoryId, string>>
  /** A nickname for each month with purchases, keyed `YYYY-MM`: `La era Concierto`. */
  eras: Record<string, string>
  /** Three to five things a friend would tease the user about. */
  observations: string[]
  /** A playful prediction for next year. */
  forecast: string
}

export interface WrappedData {
  /** Calendar year that holds most of the transactions. */
  year: number
  /** Holder's first name in title case, when a statement printed it. */
  firstName: string | null
  /** Colones per US dollar used for every `totalCrc`. */
  crcPerUsd: number
  coverage: Coverage
  totals: Totals

  /** Sections below need credit card statements. Null without card purchases. */
  merchants: MerchantsInsight | null
  /** Every category with at least one purchase, highest spend first. */
  categories: CategoryStat[] | null
  months: MonthsInsight | null
  weekdays: WeekdayInsight | null
  extremes: ExtremesInsight | null
  /** Null without a date holding two or more restaurant or bar purchases. */
  bigNight: BigNightInsight | null
  /** Null when fewer than two subscriptions were detected. */
  subscriptions: SubscriptionsInsight | null
  /** Null when no card was used in person outside Costa Rica. */
  travel: TravelInsight | null
  /** Null with fewer than two cards with purchases. */
  cards: CardStat[] | null
  quiz: Quiz | null

  /** Sections below need bank account statements. */
  sinpe: SinpeInsight | null
  cashflow: CashflowInsight | null

  /** Null when interest, fees and earned interest are all zero. */
  bankCosts: BankCostsInsight | null

  /** Built locally from the numbers. `narrative.persona` replaces it when present. */
  persona: Persona
  /** Null when the user chose to run without AI, or the AI call failed. */
  narrative: Narrative | null
}
