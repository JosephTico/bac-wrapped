/**
 * Shared contract between the insights engine and the stories.
 * `buildWrapped()` produces one `WrappedData`; every story renders from it.
 *
 * A section is `null` when the loaded statements cannot support it (for
 * example `sinpe` with only credit card statements). Stories check for null
 * to decide whether they appear at all.
 */

import type { CardBrand, Currency } from '../domain/types'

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

export type CategoryId =
  | 'delivery'
  | 'restaurants'
  | 'groceries'
  | 'transport'
  | 'fuel'
  | 'travel'
  | 'streaming'
  | 'software'
  | 'shopping'
  | 'health'
  | 'entertainment'
  | 'utilities'
  | 'education'
  | 'other'

/** 0 = Monday … 6 = Sunday. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6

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
  /** Display name: `Rappi`, `Auto Mercado`, `Anthropic`. */
  name: string
  category: CategoryId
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

export interface CategoryStat {
  id: CategoryId
  /** Spanish label: `Delivery`, `Súper`, `Suscripciones`. */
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
}

export interface PurchaseHighlight {
  merchant: string
  category: CategoryId
  date: string
  money: Money
  /** Credit card `Lugar` as printed, when present. */
  place?: string
}

export interface ExtremesInsight {
  biggest: PurchaseHighlight
  smallest: PurchaseHighlight
  /** The calendar day with the highest card spend. */
  busiestDay: { date: string; count: number; spentCrc: number }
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
  /** Places outside Costa Rica where a card was used in person or billed. */
  places: { name: string; count: number; total: DualMoney; first: string }[]
  /** Card purchases charged in USD, counted, and their share of all purchases (0–1). */
  usdPurchases: number
  usdShare: number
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

export type PersonaId =
  | 'delivery'
  | 'foodie'
  | 'groceries'
  | 'subscriber'
  | 'traveller'
  | 'sinpe'
  | 'shopper'
  | 'commuter'
  | 'balanced'

export interface Persona {
  id: PersonaId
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
  topMerchants: MerchantStat[] | null
  categories: CategoryStat[] | null
  months: MonthsInsight | null
  weekdays: WeekdayInsight | null
  extremes: ExtremesInsight | null
  /** Null when fewer than two subscriptions were detected. */
  subscriptions: SubscriptionsInsight | null
  /** Null when no purchase happened outside Costa Rica. */
  travel: TravelInsight | null
  /** Null with fewer than two cards with purchases. */
  cards: CardStat[] | null
  quiz: Quiz | null

  /** Sections below need bank account statements. */
  sinpe: SinpeInsight | null
  cashflow: CashflowInsight | null

  /** Null when interest, fees and earned interest are all zero. */
  bankCosts: BankCostsInsight | null

  persona: Persona
}
