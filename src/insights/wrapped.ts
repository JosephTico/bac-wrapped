import type { Account, StatementSet, Transaction } from '../domain/types'
import { dayNumber, inDominantYear, isoFromDay, monthRange, weekdayOf } from './dates'
import { CATEGORY_LABELS } from './labels'
import { groupMerchants, isSpendRow, resolveMerchant } from './merchants'
import { DEFAULT_CRC_PER_USD, addTo, emptySum, round2, toDual, type MoneySum } from './money'
import { buildPersona, buildQuiz } from './persona'
import { guessPlace, looksOnline, titleCase } from './normalize'
import type {
  BankCostsInsight,
  BigNightInsight,
  CardStat,
  CashflowInsight,
  CategoryId,
  CategoryStat,
  Coverage,
  ExtremesInsight,
  MerchantInfo,
  MerchantStat,
  MerchantsInsight,
  MonthStat,
  MonthsInsight,
  PurchaseHighlight,
  SinpeInsight,
  SubscriptionsInsight,
  Totals,
  TravelInsight,
  Weekday,
  WeekdayInsight,
  WrappedData,
} from './types'

/** A spend row with its merchant and its signed colones-equivalent amount. */
interface SpendRow {
  tx: Transaction
  merchant: MerchantInfo
  crc: number
}

interface Context {
  rate: number
  rows: SpendRow[]
  purchases: SpendRow[]
  spentCrc: number
  coverage: Coverage
}

/** A charge within this fraction of a merchant's median counts as the same subscription price. */
const SUBSCRIPTION_TOLERANCE = 0.15
const SUBSCRIPTION_MIN_MONTHS = 3
/** Share of billed months that must hold exactly one charge. */
const SUBSCRIPTION_SINGLE_CHARGE_SHARE = 0.8
/** Days counted as "payday": the payroll credit date and the two after it. */
const PAYDAY_WINDOW_DAYS = 3
const MAX_MEMOS = 12

export function buildWrapped(
  loaded: StatementSet,
  options: { merchants?: MerchantInfo[]; crcPerUsd?: number } = {},
): WrappedData {
  const { year, set } = inDominantYear(loaded)
  const rate = options.crcPerUsd ?? DEFAULT_CRC_PER_USD
  const toCrc = (tx: Transaction) => (tx.currency === 'CRC' ? tx.amount : tx.amount * rate)
  const accounts = new Map(set.accounts.map((account) => [account.id, account]))
  const isCard = (tx: Transaction) => (accounts.get(tx.accountId)?.kind ?? kindFromId(tx.accountId)) === 'credit-card'

  const coverage = buildCoverage(set)

  const fromAi = new Map((options.merchants ?? []).map((info) => [info.key, info]))
  const groups = groupMerchants(set, rate)
  const infoByTx = new Map<Transaction, MerchantInfo>()
  for (const group of groups.values()) {
    const info = resolveMerchant(group, fromAi.get(group.key))
    for (const tx of group.rows) infoByTx.set(tx, info)
  }
  const rows: SpendRow[] = []
  for (const tx of set.transactions) {
    if (!isSpendRow(tx)) continue
    rows.push({ tx, merchant: infoByTx.get(tx)!, crc: tx.kind === 'refund' ? -toCrc(tx) : toCrc(tx) })
  }
  const purchases = rows.filter((row) => row.tx.kind === 'purchase')

  const spentSum = emptySum()
  for (const row of rows) addTo(spentSum, row.tx.currency, row.tx.kind === 'refund' ? -row.tx.amount : row.tx.amount)
  const spent = toDual(spentSum, rate)
  const coveredDays = dayNumber(coverage.to) - dayNumber(coverage.from) + 1
  const totals: Totals = {
    movements: set.transactions.length,
    activeDays: new Set(set.transactions.map((tx) => tx.date)).size,
    purchases: purchases.length,
    merchants: new Set(purchases.map((row) => row.merchant.key)).size,
    spent,
    spentPerDayCrc: round2(spent.totalCrc / coveredDays),
    averageTicketCrc: purchases.length ? round2(purchases.reduce((sum, row) => sum + row.crc, 0) / purchases.length) : 0,
  }

  const context: Context = { rate, rows, purchases, spentCrc: spent.totalCrc, coverage }
  const hasPurchases = purchases.length > 0
  const bankRows = set.transactions.filter((tx) => !isCard(tx))
  const payrollDates = bankRows.filter((tx) => tx.kind === 'payroll' && tx.direction === 'in').map((tx) => tx.date)

  const merchants = hasPurchases ? buildMerchants(context) : null
  const categories = hasPurchases ? buildCategories(context) : null
  const travel = hasPurchases ? buildTravel(context) : null
  const sinpe = buildSinpe(bankRows, toCrc, set)
  const cashflow = buildCashflow(bankRows, set.accounts, rate)

  const data: WrappedData = {
    year,
    firstName: firstName(set),
    crcPerUsd: rate,
    coverage,
    totals,
    merchants,
    categories,
    months: hasPurchases ? buildMonths(context) : null,
    weekdays: hasPurchases ? buildWeekdays(context, payrollDates) : null,
    extremes: hasPurchases ? buildExtremes(context) : null,
    bigNight: hasPurchases ? buildBigNight(context) : null,
    subscriptions: hasPurchases ? buildSubscriptions(context) : null,
    travel,
    cards: hasPurchases ? buildCards(context, set.accounts) : null,
    quiz: null,
    sinpe,
    cashflow,
    bankCosts: buildBankCosts(set.transactions, isCard, rate),
    persona: { title: '', reason: '' },
    narrative: null,
  }
  data.quiz = buildQuiz(data)
  data.persona = buildPersona(data)
  return data
}

function kindFromId(accountId: string): Account['kind'] {
  return accountId.startsWith('cc:') ? 'credit-card' : 'bank-account'
}

function buildCoverage(set: StatementSet): Coverage {
  let from = ''
  let to = ''
  const months = new Set<string>()
  for (const tx of set.transactions) {
    if (!from || tx.date < from) from = tx.date
    if (!to || tx.date > to) to = tx.date
    months.add(tx.date.slice(0, 7))
  }
  if (!from) {
    // No rows at all: fall back to the statement dates so the range is still valid.
    const dates = set.statements.flatMap((s) => [s.periodStart ?? s.statementDate, s.statementDate]).sort()
    from = dates[0] ?? new Date().toISOString().slice(0, 10)
    to = dates.at(-1) ?? from
  }
  return {
    from,
    to,
    months: months.size,
    statements: set.statements.length,
    cards: set.accounts.filter((a) => a.kind === 'credit-card').length,
    bankAccounts: set.accounts.filter((a) => a.kind === 'bank-account').length,
  }
}

function firstName(set: StatementSet): string | null {
  const holder = set.statements.find((s) => s.holderName?.trim())?.holderName
  const token = holder?.trim().split(/\s+/)[0]
  return token ? titleCase(token) : null
}

/** Key with the highest value; ties go to the first key in insertion order. */
function argMax<K>(values: Map<K, number>): K | null {
  let best: K | null = null
  let bestValue = -Infinity
  for (const [key, value] of values) {
    if (value > bestValue) {
      best = key
      bestValue = value
    }
  }
  return best
}

function bump<K>(map: Map<K, number>, key: K, by: number): void {
  map.set(key, (map.get(key) ?? 0) + by)
}

function share(totalCrc: number, spentCrc: number): number {
  return spentCrc > 0 ? totalCrc / spentCrc : 0
}

function buildMerchants(context: Context): MerchantsInsight {
  const byKey = new Map<string, SpendRow[]>()
  for (const row of context.rows) {
    const list = byKey.get(row.merchant.key)
    if (list) list.push(row)
    else byKey.set(row.merchant.key, [row])
  }
  const stats: MerchantStat[] = []
  for (const [key, rows] of byKey) {
    const purchases = rows.filter((row) => row.tx.kind === 'purchase')
    if (!purchases.length) continue
    const info = rows[0].merchant
    const sum = emptySum()
    for (const row of rows) addTo(sum, row.tx.currency, row.tx.kind === 'refund' ? -row.tx.amount : row.tx.amount)
    const total = toDual(sum, context.rate)
    const weekdays = new Map<Weekday, number>()
    for (const row of purchases) bump(weekdays, weekdayOf(row.tx.date), 1)
    const biggest = purchases.reduce((a, b) => (b.crc > a.crc ? b : a))
    const dates = purchases.map((row) => row.tx.date).sort()
    stats.push({
      key,
      name: info.name,
      category: info.category,
      online: info.online,
      count: purchases.length,
      total,
      share: share(total.totalCrc, context.spentCrc),
      first: dates[0],
      last: dates.at(-1)!,
      biggest: { amount: biggest.tx.amount, currency: biggest.tx.currency, date: biggest.tx.date },
      favouriteWeekday: mostCommonWeekday(weekdays),
      monthsActive: new Set(dates.map((date) => date.slice(0, 7))).size,
    })
  }
  const bySpend = [...stats].sort((a, b) => b.total.totalCrc - a.total.totalCrc || b.count - a.count || cmp(a.key, b.key))
  const byVisits = [...stats].sort((a, b) => b.count - a.count || b.total.totalCrc - a.total.totalCrc || cmp(a.key, b.key))
  return { bySpend: bySpend.slice(0, 10), byVisits: byVisits.slice(0, 5) }
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function mostCommonWeekday(counts: Map<Weekday, number>): Weekday {
  let best: Weekday = 0
  for (let day = 1; day < 7; day++) {
    if ((counts.get(day as Weekday) ?? 0) > (counts.get(best) ?? 0)) best = day as Weekday
  }
  return best
}

function buildCategories(context: Context): CategoryStat[] {
  const sums = new Map<CategoryId, MoneySum>()
  const counts = new Map<CategoryId, number>()
  const merchantSpend = new Map<CategoryId, Map<string, number>>()
  for (const row of context.rows) {
    const id = row.merchant.category
    let sum = sums.get(id)
    if (!sum) {
      sum = emptySum()
      sums.set(id, sum)
      merchantSpend.set(id, new Map())
    }
    addTo(sum, row.tx.currency, row.tx.kind === 'refund' ? -row.tx.amount : row.tx.amount)
    if (row.tx.kind === 'purchase') bump(counts, id, 1)
    bump(merchantSpend.get(id)!, row.merchant.name, row.crc)
  }
  const list: CategoryStat[] = []
  for (const [id, sum] of sums) {
    const count = counts.get(id) ?? 0
    if (!count) continue
    const total = toDual(sum, context.rate)
    list.push({
      id,
      label: CATEGORY_LABELS[id],
      count,
      total,
      share: share(total.totalCrc, context.spentCrc),
      topMerchant: argMax(merchantSpend.get(id)!)!,
    })
  }
  return list.sort((a, b) => b.total.totalCrc - a.total.totalCrc || b.count - a.count || cmp(a.id, b.id))
}

function buildMonths(context: Context): MonthsInsight {
  const months = new Map<string, { count: number; sum: MoneySum; merchants: Map<string, number>; categories: Map<CategoryId, number> }>()
  for (const month of monthRange(context.coverage.from, context.coverage.to)) {
    months.set(month, { count: 0, sum: emptySum(), merchants: new Map(), categories: new Map() })
  }
  for (const row of context.rows) {
    const month = months.get(row.tx.date.slice(0, 7))!
    if (row.tx.kind === 'purchase') month.count += 1
    addTo(month.sum, row.tx.currency, row.tx.kind === 'refund' ? -row.tx.amount : row.tx.amount)
    bump(month.merchants, row.merchant.name, row.crc)
    bump(month.categories, row.merchant.category, row.crc)
  }
  const list: MonthStat[] = [...months].map(([month, m]) => ({
    month,
    count: m.count,
    spent: toDual(m.sum, context.rate),
    topMerchant: m.count ? argMax(m.merchants) : null,
    topCategory: m.count ? argMax(m.categories) : null,
  }))
  // A month the coverage only partly reaches (a card cut on the 6th) would win `quietest` by accident.
  const withPurchases = list.filter((m) => m.count > 0)
  const whole = withPurchases.filter((m) => isWholeMonth(m.month, context.coverage))
  const candidates = whole.length >= 2 ? whole : withPurchases
  const peak = candidates.reduce((a, b) => (b.spent.totalCrc > a.spent.totalCrc ? b : a))
  const quietest = candidates.reduce((a, b) => (b.spent.totalCrc < a.spent.totalCrc ? b : a))
  return { list, peak: peak.month, quietest: quietest.month }
}

/** True when the coverage runs from the month's first day through its last. */
function isWholeMonth(month: string, coverage: Coverage): boolean {
  const first = `${month}-01`
  const last = isoFromDay(dayNumber(nextMonthStart(month)) - 1)
  return coverage.from <= first && coverage.to >= last
}

function nextMonthStart(month: string): string {
  const year = Number(month.slice(0, 4))
  const next = Number(month.slice(5, 7)) + 1
  return next > 12 ? `${year + 1}-01-01` : `${year}-${String(next).padStart(2, '0')}-01`
}

/** Net card spend per calendar day, colones-equivalent. */
function dailySpend(context: Context): Map<number, number> {
  const days = new Map<number, number>()
  for (const row of context.rows) bump(days, dayNumber(row.tx.date), row.crc)
  return days
}

function buildWeekdays(context: Context, payrollDates: string[]): WeekdayInsight {
  const list = ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).map((weekday) => ({ weekday, count: 0, spentCrc: 0 }))
  for (const row of context.rows) {
    const entry = list[weekdayOf(row.tx.date)]
    if (row.tx.kind === 'purchase') entry.count += 1
    entry.spentCrc += row.crc
  }
  for (const entry of list) entry.spentCrc = round2(entry.spentCrc)
  const busiest = list.reduce((a, b) => (b.count > a.count || (b.count === a.count && b.spentCrc > a.spentCrc) ? b : a)).weekday
  const weekendShare = (list[5].count + list[6].count) / context.purchases.length
  return { list, busiest, weekendShare, paydayMultiplier: paydayMultiplier(context, payrollDates) }
}

function paydayMultiplier(context: Context, payrollDates: string[]): number | null {
  if (!payrollDates.length) return null
  const first = dayNumber(context.coverage.from)
  const last = dayNumber(context.coverage.to)
  const paydays = new Set<number>()
  for (const date of payrollDates) {
    for (let offset = 0; offset < PAYDAY_WINDOW_DAYS; offset++) {
      const day = dayNumber(date) + offset
      if (day >= first && day <= last) paydays.add(day)
    }
  }
  const spend = dailySpend(context)
  let paySum = 0
  let otherSum = 0
  for (let day = first; day <= last; day++) {
    if (paydays.has(day)) paySum += spend.get(day) ?? 0
    else otherSum += spend.get(day) ?? 0
  }
  const otherDays = last - first + 1 - paydays.size
  if (!paydays.size || !otherDays || otherSum <= 0) return null
  return round2(paySum / paydays.size / (otherSum / otherDays))
}

function highlight(row: SpendRow): PurchaseHighlight {
  return {
    merchant: row.merchant.name,
    category: row.merchant.category,
    date: row.tx.date,
    money: { amount: row.tx.amount, currency: row.tx.currency },
    ...(row.merchant.city ? { city: row.merchant.city } : {}),
  }
}

/** Longest run of consecutive day numbers satisfying `test`, within [first, last]. */
function longestRun(first: number, last: number, test: (day: number) => boolean): { days: number; from: string; to: string } {
  let best = { days: 0, start: first }
  let start = -1
  for (let day = first; day <= last + 1; day++) {
    if (day <= last && test(day)) {
      if (start < 0) start = day
    } else if (start >= 0) {
      if (day - start > best.days) best = { days: day - start, start }
      start = -1
    }
  }
  return { days: best.days, from: isoFromDay(best.start), to: isoFromDay(best.start + Math.max(best.days - 1, 0)) }
}

function buildExtremes(context: Context): ExtremesInsight {
  const biggest = context.purchases.reduce((a, b) => (b.crc > a.crc ? b : a))
  const smallest = context.purchases.reduce((a, b) => (b.crc < a.crc ? b : a))

  const spend = dailySpend(context)
  const counts = new Map<number, number>()
  for (const row of context.purchases) bump(counts, dayNumber(row.tx.date), 1)
  let busiest = -1
  for (const [day, value] of spend) {
    if (!counts.has(day)) continue
    if (busiest < 0 || value > spend.get(busiest)!) busiest = day
  }

  const purchaseDays = [...counts.keys()].sort((a, b) => a - b)
  const first = dayNumber(context.coverage.from)
  const last = dayNumber(context.coverage.to)
  return {
    biggest: highlight(biggest),
    smallest: highlight(smallest),
    busiestDay: { date: isoFromDay(busiest), count: counts.get(busiest)!, spentCrc: round2(spend.get(busiest)!) },
    spendingStreak: longestRun(purchaseDays[0], purchaseDays.at(-1)!, (day) => counts.has(day)),
    quietStreak: longestRun(first, last, (day) => !counts.has(day)),
  }
}

function buildBigNight(context: Context): BigNightInsight | null {
  const nights = new Map<string, SpendRow[]>()
  for (const row of context.purchases) {
    if (row.merchant.category !== 'restaurants' && row.merchant.category !== 'bars') continue
    const list = nights.get(row.tx.date)
    if (list) list.push(row)
    else nights.set(row.tx.date, [row])
  }
  let best: BigNightInsight | null = null
  for (const [date, rows] of nights) {
    const places = [...new Set(rows.map((row) => row.merchant.name))]
    if (places.length < 2) continue
    const spentCrc = round2(rows.reduce((sum, row) => sum + row.crc, 0))
    if (!best || spentCrc > best.spentCrc) best = { date, spentCrc, places }
  }
  return best
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

function buildSubscriptions(context: Context): SubscriptionsInsight | null {
  const byKey = new Map<string, SpendRow[]>()
  for (const row of context.rows) {
    const list = byKey.get(row.merchant.key)
    if (list) list.push(row)
    else byKey.set(row.merchant.key, [row])
  }
  const list: SubscriptionsInsight['list'] = []
  const totalSum = emptySum()
  let monthlyCrc = 0
  for (const rows of byKey.values()) {
    const charges = rows.filter((row) => row.tx.kind === 'purchase')
    if (!charges.length) continue
    // Billing happens in one currency; compare charges in the one used most.
    const usd = charges.filter((row) => row.tx.currency === 'USD')
    const billed = usd.length * 2 > charges.length ? usd : charges.filter((row) => row.tx.currency === 'CRC')
    if (billed.length !== charges.length) continue
    const amounts = billed.map((row) => row.tx.amount)
    const typical = median(amounts)
    if (amounts.some((amount) => Math.abs(amount - typical) > typical * SUBSCRIPTION_TOLERANCE)) continue
    const perMonth = new Map<string, number>()
    for (const row of billed) bump(perMonth, row.tx.date.slice(0, 7), 1)
    const months = perMonth.size
    if (months < SUBSCRIPTION_MIN_MONTHS) continue
    // A fixed fare paid several times a month is not a subscription.
    const singleCharge = [...perMonth.values()].filter((count) => count === 1).length
    if (singleCharge < months * SUBSCRIPTION_SINGLE_CHARGE_SHARE) continue
    const sum = emptySum()
    for (const row of rows) addTo(sum, row.tx.currency, row.tx.kind === 'refund' ? -row.tx.amount : row.tx.amount)
    addTo(totalSum, 'CRC', sum.crc)
    addTo(totalSum, 'USD', sum.usd)
    const currency = billed[0].tx.currency
    monthlyCrc += currency === 'CRC' ? typical : typical * context.rate
    list.push({
      merchant: rows[0].merchant.name,
      category: rows[0].merchant.category,
      typical: { amount: round2(typical), currency },
      months,
      total: toDual(sum, context.rate),
    })
  }
  if (list.length < 2) return null
  list.sort((a, b) => b.total.totalCrc - a.total.totalCrc || cmp(a.merchant, b.merchant))
  return { list, total: toDual(totalSum, context.rate), monthlyCrc: round2(monthlyCrc) }
}

/**
 * Where an in-person card row happened. A purchase's own `Lugar` decides when
 * it names a country or a known city, so a ride abroad lands abroad even when
 * the merchant usually bills from Costa Rica; otherwise the merchant's info
 * decides. A `Lugar` that is a billing phone or site says nothing about where
 * the cardholder was. Null for online merchants.
 */
function wherePurchased(row: SpendRow): { country: string | null; city: string | null } | null {
  const { merchant, tx } = row
  if (merchant.online) return null
  if (tx.kind !== 'tax' && tx.place && !looksOnline([tx.description], tx.place)) {
    const where = guessPlace(tx.place)
    if (where.country) {
      return { country: where.country, city: where.city ?? (where.country === merchant.country ? merchant.city : null) }
    }
  }
  return { country: merchant.country, city: merchant.city }
}

function buildTravel(context: Context): TravelInsight | null {
  const places = new Map<string, { city: string | null; country: string; count: number; sum: MoneySum; first: string }>()
  for (const row of context.rows) {
    const where = wherePurchased(row)
    if (!where?.country || where.country === 'CR') continue
    const { country, city } = where
    const id = `${country}|${city ?? ''}`
    let place = places.get(id)
    if (!place) {
      place = { city, country, count: 0, sum: emptySum(), first: row.tx.date }
      places.set(id, place)
    }
    if (row.tx.kind === 'purchase') place.count += 1
    if (row.tx.date < place.first) place.first = row.tx.date
    addTo(place.sum, row.tx.currency, row.tx.kind === 'refund' ? -row.tx.amount : row.tx.amount)
  }
  const list = [...places.values()]
    .filter((place) => place.count > 0)
    .sort((a, b) => cmp(a.first, b.first) || b.count - a.count)
    .map(({ city, country, count, sum, first }) => ({ city, country, count, total: toDual(sum, context.rate), first }))
  if (!list.length) return null
  return { places: list, countries: new Set(list.map((place) => place.country)).size }
}

function buildCards(context: Context, accounts: Account[]): CardStat[] | null {
  const cards: CardStat[] = []
  for (const account of accounts) {
    if (account.kind !== 'credit-card') continue
    const rows = context.rows.filter((row) => row.tx.accountId === account.id)
    const count = rows.filter((row) => row.tx.kind === 'purchase').length
    if (!count) continue
    const sum = emptySum()
    const merchants = new Map<string, number>()
    for (const row of rows) {
      addTo(sum, row.tx.currency, row.tx.kind === 'refund' ? -row.tx.amount : row.tx.amount)
      bump(merchants, row.merchant.name, row.crc)
    }
    const total = toDual(sum, context.rate)
    cards.push({
      accountId: account.id,
      label: account.label,
      ...(account.brand ? { brand: account.brand } : {}),
      ...(account.loyaltyPlan ? { loyaltyPlan: account.loyaltyPlan } : {}),
      count,
      total,
      share: share(total.totalCrc, context.spentCrc),
      topMerchant: argMax(merchants),
    })
  }
  if (cards.length < 2) return null
  return cards.sort((a, b) => b.total.totalCrc - a.total.totalCrc || cmp(a.accountId, b.accountId))
}

/** Memos that say nothing: the bank's own default text and bare transfer words. */
const GENERIC_MEMO =
  /^(?:transferencia(?: sinpe?\w*)?(?: movil)?|transf\w*|sinpe(?: movil)?|sin descripcion|pago|envio|deposito|dinero|plata|varios|n\/?a)$/

function normaliseMemo(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function buildSinpe(bankRows: Transaction[], toCrc: (tx: Transaction) => number, set: StatementSet): SinpeInsight | null {
  const rows = bankRows.filter((tx) => tx.kind === 'sinpe-movil')
  if (!rows.length) return null

  const sent = { count: 0, totalCrc: 0 }
  const received = { count: 0, totalCrc: 0 }
  const sentAmounts = new Map<number, number>()
  let biggest = rows[0]
  for (const tx of rows) {
    const side = tx.direction === 'out' ? sent : received
    side.count += 1
    side.totalCrc += toCrc(tx)
    if (tx.direction === 'out') bump(sentAmounts, tx.amount, 1)
    if (toCrc(tx) > toCrc(biggest)) biggest = tx
  }
  sent.totalCrc = round2(sent.totalCrc)
  received.totalCrc = round2(received.totalCrc)

  let favouriteAmount: SinpeInsight['favouriteAmount'] = null
  for (const [amount, count] of sentAmounts) {
    if (count >= 2 && (!favouriteAmount || count > favouriteAmount.count || (count === favouriteAmount.count && amount > favouriteAmount.amount))) {
      favouriteAmount = { amount, count }
    }
  }

  const ownNames = new Set(
    set.statements.flatMap((s) => (s.holderName ? normaliseMemo(s.holderName).split(' ') : [])),
  )
  const memoRows = new Map<string, Transaction[]>()
  let blank = 0
  for (const tx of rows) {
    const text = tx.detail?.trim()
    if (!text) {
      blank += 1
      continue
    }
    const norm = normaliseMemo(text)
    if (norm.length < 3 || /^\d+$/.test(norm.replace(/ /g, '')) || GENERIC_MEMO.test(norm)) continue
    if (ownNames.size && norm.split(' ').every((word) => ownNames.has(word))) continue
    const list = memoRows.get(norm)
    if (list) list.push(tx)
    else memoRows.set(norm, [tx])
  }
  // Rare beats repeated, then longer beats shorter.
  const memos = [...memoRows]
    .sort((a, b) => a[1].length - b[1].length || b[0].length - a[0].length || cmp(a[0], b[0]))
    .slice(0, MAX_MEMOS)
    .map(([, list]) => {
      const tx = list[0]
      return { detail: tx.detail!.trim(), amount: tx.amount, direction: tx.direction, date: tx.date }
    })

  return {
    sent,
    received,
    favouriteAmount,
    biggest: {
      amount: biggest.amount,
      direction: biggest.direction,
      date: biggest.date,
      ...(biggest.detail ? { detail: biggest.detail } : {}),
    },
    memos,
    blankShare: blank / rows.length,
  }
}

function accountDigits(value: string): string {
  return value.replace(/\D/g, '').replace(/^0+/, '')
}

function buildCashflow(bankRows: Transaction[], accounts: Account[], rate: number): CashflowInsight | null {
  if (!bankRows.length) return null
  const own = new Set(accounts.flatMap((a) => (a.accountNumber ? [accountDigits(a.accountNumber)] : [])))
  const isInternal = (tx: Transaction) =>
    tx.kind === 'transfer' && !!tx.counterpartyAccount && own.has(accountDigits(tx.counterpartyAccount))

  const inflow = emptySum()
  const outflow = emptySum()
  const payroll = emptySum()
  const withdrawals = emptySum()
  const cardPayments = emptySum()
  let payrollCount = 0
  let withdrawalCount = 0
  let cardPaymentCount = 0
  for (const tx of bankRows) {
    if (tx.kind === 'card-payment') {
      if (tx.direction === 'out') {
        cardPaymentCount += 1
        addTo(cardPayments, tx.currency, tx.amount)
      }
      continue
    }
    if (isInternal(tx)) continue
    addTo(tx.direction === 'in' ? inflow : outflow, tx.currency, tx.amount)
    if (tx.kind === 'payroll' && tx.direction === 'in') {
      payrollCount += 1
      addTo(payroll, tx.currency, tx.amount)
    }
    if (tx.kind === 'cash-withdrawal' && tx.direction === 'out') {
      withdrawalCount += 1
      addTo(withdrawals, tx.currency, tx.amount)
    }
  }
  return {
    in: toDual(inflow, rate),
    out: toDual(outflow, rate),
    payroll: payrollCount ? { count: payrollCount, total: toDual(payroll, rate) } : null,
    withdrawals: { count: withdrawalCount, total: toDual(withdrawals, rate) },
    cardPayments: { count: cardPaymentCount, total: toDual(cardPayments, rate) },
  }
}

function buildBankCosts(
  transactions: Transaction[],
  isCard: (tx: Transaction) => boolean,
  rate: number,
): BankCostsInsight | null {
  const interest = emptySum()
  const fees = emptySum()
  const earned = emptySum()
  for (const tx of transactions) {
    if (tx.kind === 'fee') {
      addTo(fees, tx.currency, tx.direction === 'out' ? tx.amount : -tx.amount)
    } else if (tx.kind === 'interest') {
      if (isCard(tx)) addTo(interest, tx.currency, tx.direction === 'out' ? tx.amount : -tx.amount)
      else addTo(earned, tx.currency, tx.direction === 'in' ? tx.amount : -tx.amount)
    }
  }
  const costs = { interest: toDual(interest, rate), fees: toDual(fees, rate), interestEarned: toDual(earned, rate) }
  if (!costs.interest.totalCrc && !costs.fees.totalCrc && !costs.interestEarned.totalCrc) return null
  return costs
}
