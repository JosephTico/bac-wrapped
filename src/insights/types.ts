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

import type { BankId, CardBrand, Currency } from '../domain/types'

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

/** Card activity of the year. Bank movements are not counted here. */
export interface Totals {
  /** Card purchases, counted. */
  purchases: number
  /** Distinct dates with at least one card purchase. */
  activeDays: number
  /** The most card purchases made on a single date, and that date. Null without purchases. */
  mostInADay: { date: string; count: number } | null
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

/** One line of a ranking: a merchant and what was spent there. */
export interface RankedMerchant {
  /** Normalised key, as `MerchantStat.key`. */
  key: string
  name: string
  /** Purchases. */
  count: number
  /** Colones-equivalent spend. */
  totalCrc: number
}

/** One purchase in a ranking. */
export interface RankedPurchase {
  /** ISO date. */
  date: string
  /** The merchant's display name. */
  name: string
  /** As charged, in its own currency (the type `biggest` already uses). */
  amount: Money
  /** Colones-equivalent: what the list is ordered by. */
  totalCrc: number
}

export interface MerchantsInsight {
  /** Top 10 by `total.totalCrc`. */
  bySpend: MerchantStat[]
  /** Top 5 by `count`. */
  byVisits: MerchantStat[]
  /**
   * Every merchant by spend, biggest first, at most 100. Its first entries are
   * `bySpend`'s, in the same order. Shown on the device only, never sent.
   */
  ranking: RankedMerchant[]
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
  /** The category's merchants by spend, biggest first, all of them up to 100. The first one's name is `topMerchant`. Device only. */
  merchants: RankedMerchant[]
}

export interface MonthStat {
  /** `YYYY-MM`. */
  month: string
  /** Card purchases in the month. */
  count: number
  spent: DualMoney
  /** Display name of the merchant with the highest spend in the month. */
  topMerchant: string | null
  /** Up to three display names by spend; the first equals `topMerchant`. */
  topMerchants: string[]
  topCategory: CategoryId | null
  /**
   * The place outside Costa Rica with the most in-person purchases in the
   * month, among the places `TravelInsight` lists; null when none.
   */
  abroad: { city: string | null; country: string } | null
  /** The month's biggest purchases, biggest first, at most 10. Device only. */
  purchases: RankedPurchase[]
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

/**
 * The most expensive outing of the year: the date with the highest spend
 * across `restaurants` and `bars`, whatever its number of stops, so the
 * claim "the most expensive" is exact.
 */
export interface BigNightInsight {
  date: string
  spentCrc: number
  /** That date's stops in statement order, one per merchant, with what was spent at each. At least one. */
  stops: { name: string; category: CategoryId; crc: number }[]
  /** Dates in the year with at least one such purchase. */
  outings: number
  /** `spentCrc` divided by the median spend of those dates: 3.2 means 3.2 times a usual outing. */
  multiple: number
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
  /** ATM and cardless cash withdrawals in the year, counted. */
  cashWithdrawals: number
}

/**
 * The people behind the incoming bank transfers. Names are other people's:
 * they stay on the device and never enter the digest. Outgoing transfers
 * print only an account number, so they are not part of this section.
 */
export interface PeopleInsight {
  /**
   * Who sent money, as the statement names them (`TEF DE:`, `SINPE-PIN DE:`,
   * `CD SINPE`), in title case, most money first, up to five. The holder's
   * own name and the loaded accounts are left out.
   */
  senders: { name: string; count: number; total: DualMoney }[]
  /**
   * The day with the most incoming SINPE Móvil, when it had at least three:
   * the day the holder collected from a group. `memos` are that day's
   * descriptions, blanks dropped.
   */
  collection: { date: string; count: number; totalCrc: number; memos: string[] } | null
}

export interface SalaryInsight {
  /** Payroll credits in the year, aguinaldo and FCL excluded. */
  paydays: number
  /** Net pay that reached the accounts on those paydays. */
  total: DualMoney
  /** The usual net pay of one payday: the median payroll credit, in the currency most paydays used. */
  typical: Money
  /** The largest payroll credit. */
  biggest: Money & { date: string }
  /**
   * The month from which net pay stayed at least 3 % above the months before
   * it, and by how much (0.06 is 6 %). Null without one.
   */
  raise: { month: string; change: number } | null
  /** A credit whose description says aguinaldo. */
  aguinaldo: Money | null
  /** A credit from the Fondo de Capitalización Laboral (`FCL` in the description). */
  fcl: Money | null
  /**
   * Mean daily card spend on a payday and the two days after it, divided by
   * the mean on every other day. Null without card purchases.
   */
  paydayMultiplier: number | null
  /**
   * Mean daily card spend in colones: on a payday and the two days after it,
   * and on every other day. Null without card purchases.
   */
  paydaySpend: { paydayCrc: number; otherCrc: number } | null
}

/**
 * What the employer withheld before the net pay arrived, estimated from the
 * mean monthly net pay with the year's Caja worker rate and salary income-tax
 * brackets. It assumes one salaried job, no tax credits and no other
 * deductions, so it is always shown as an estimate.
 */
export interface DeductionsInsight {
  /** Months of salary the estimate covers. */
  months: number
  /** Estimated gross salary over those months. */
  grossCrc: number
  /** Worker contribution to the Caja (CCSS and Banco Popular). */
  cajaCrc: number
  /** Income tax withheld on the salary. */
  rentaCrc: number
  /** `(cajaCrc + rentaCrc) / grossCrc`, 0–1. */
  share: number
  /** Social charges the employer paid on top of the gross. */
  employerCrc: number
}

export interface BankCostsInsight {
  /**
   * Card interest that stayed charged. Each statement bills the period's
   * interest provisionally and the next statement reverses it when the card
   * was paid on time, so, per card and statements in order: every interest
   * concept that is neither provisional nor such a reversal, plus, for each
   * pair of consecutive statements, the part of the first one's provisional
   * interest the second did not reverse (never below zero). The last
   * statement's provisional interest, the first statement's reversal and the
   * provisional interest of a statement whose successor is missing are left
   * out: their fate lies outside the loaded statements.
   */
  interest: DualMoney
  /** Commissions and other bank charges. */
  fees: DualMoney
  /** `fees` by concept, largest first. */
  feeLines: { concept: 'min-balance' | 'annual-fee' | 'atm' | 'other'; count: number; total: DualMoney }[]
  /** Interest earned on bank accounts. */
  interestEarned: DualMoney
}

/** One loyalty plan of one card. */
export interface RewardsPlan {
  accountId: string
  /** Masked label, e.g. `MASTERCARD ···8054`. */
  label: string
  brand?: CardBrand
  /** Plan name for display: `Cash Back Premium`, `Millas Plus`, `Membership Rewards`. */
  plan: string
  /** From the plan's name. */
  kind: 'cashback' | 'miles' | 'points'
  /** Units available at the last statement of the year (`Asignados` is a running balance). */
  balance: number
  /**
   * Units earned over the year, estimated from the balances: every rise between
   * consecutive statements, plus the whole balance of a statement that follows a
   * fall (a redemption empties the plan and what is there accrued since). A lower
   * bound: what accrued between the previous cut and a redemption is not visible.
   */
  earned: number
  /** Units taken away for paying late (`Deducción por atraso`). */
  lateDeduction: number
  /** `earned` in colones, for plans whose unit has a published value. */
  valueCrc: number | null
  /** `balance` in colones, same condition. */
  balanceCrc: number | null
  /** `valueCrc` over the card's purchases in the statements the estimate covers, 0–1. */
  rate: number | null
}

export interface RewardsInsight {
  /** Plans with at least one unit earned or in balance, most earned first. */
  plans: RewardsPlan[]
  /** Points turned into money on a card (`PAGO RED PUNTOS`). Null when it never happened. */
  redeemed: { count: number; total: DualMoney } | null
}

export interface CardStat {
  accountId: string
  /**
   * Masked label, e.g. `MASTERCARD ···8054`, or `Débito ···1234` for a debit
   * card on an account. Starts with the bank's name when the set holds more
   * than one bank: `BCR · Débito ···1234`.
   */
  label: string
  /** Issuing bank of the card; `other` for a bank read with AI, named by `bankName`. */
  bank: BankId
  /** `other` only: the bank's name as its statement prints it. */
  bankName?: string
  /** Credit or debit: a debit card's purchases are printed on its account's statement. */
  kind: 'credit' | 'debit'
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
 * Labels written by the AI layer from a digest of `WrappedData`: month names,
 * a persona, observations and a forecast. Spanish with Costa Rican voseo.
 * Story titles and teasers are always built in. Stories fall back to their own
 * copy for anything missing, and the app discards any line that cites a number
 * absent from the digest.
 */
export interface Narrative {
  /** Null when the model's persona failed a check; the local `persona` is used. */
  persona: Persona | null
  /** A nickname for each month with purchases, keyed `YYYY-MM`: `La era Concierto`. */
  eras: Record<string, string>
  /** Up to five things a friend would tease the user about. May be empty. */
  observations: string[]
  /** A playful prediction for next year. Null when it failed a check. */
  forecast: string | null
}

export interface WrappedData {
  /** Calendar year that holds most of the transactions. */
  year: number
  /**
   * Banks of the loaded statements: BAC first when present, then the others by
   * their first statement. `other` appears once per bank the app does not know,
   * told apart by the name its statements print, so the length counts banks.
   */
  banks: BankId[]
  /** Holder's first name in title case, when a statement printed it. */
  firstName: string | null
  /**
   * How dollars became colones in every `totalCrc`. `bccr`: each amount at
   * the Banco Central reference sale rate of its own day. `fixed`: every
   * amount at `crcPerUsd`, because no rates were available.
   */
  fx: 'bccr' | 'fixed'
  /** Colones per US dollar. With `bccr` it is the spend-weighted mean of the rates applied. */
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
  /** Null without a restaurant or bar purchase. */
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
  /** Null without a named sender and without a collection day. */
  people: PeopleInsight | null
  /** Null without payroll credits. */
  salary: SalaryInsight | null
  /** Null without payroll credits, or when the year has no tax table. */
  deductions: DeductionsInsight | null

  /** Null when interest, fees and earned interest are all zero. */
  bankCosts: BankCostsInsight | null

  /** Null without any plan that assigned units. */
  rewards: RewardsInsight | null

  /** Built locally from the numbers. `narrative.persona` replaces it when present. */
  persona: Persona
  /** Null when the user chose to run without AI, or the AI call failed. */
  narrative: Narrative | null
}
