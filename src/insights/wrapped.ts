import { BANK_NAMES, type Account, type BankId, type ParsedStatement, type StatementSet, type Transaction } from '../domain/types'
import { plainText } from '../domain/counterparty'
import { dayNumber, inDominantYear, isoFromDay, monthRange, weekdayOf } from './dates'
import { CATEGORY_LABELS } from './labels'
import { groupMerchants, isSpendRow, resolveMerchant } from './merchants'
import { Converter, DEFAULT_CRC_PER_USD, addTo, emptySum, mergeInto, round2, toDual, type MoneySum } from './money'
import { buildDeductions, buildPeople, buildSalary, classifyIncome, type PaydayEffect } from './bank'
import { buildBankCosts } from './costs'
import { buildRewards, type CardSpend } from './rewards'
import { usableSet } from './usable'
import { normaliseMemo, writtenMemo } from '../domain/memos'
import { buildPersona, buildQuiz } from './persona'
import { guessPlace, knownCity, looksOnline, titleCase } from './normalize'
import type {
  BigNightInsight,
  CardStat,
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
  RankedMerchant,
  RankedPurchase,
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
  /**
   * The merchant as the statements and our own rules describe it, without the
   * AI's answer. Travel reads where a purchase happened from this and the row's
   * `Lugar` only: the AI may complete a city or mark a merchant online, nothing more.
   */
  local: MerchantInfo
  /** Colones-equivalent at the rate of the row's own date; negative for refunds. */
  crc: number
}

/** Adds a spend row to a sum: purchases and taxes add, refunds subtract. */
function addRow(sum: MoneySum, row: SpendRow): void {
  addTo(sum, row.tx.currency, row.tx.kind === 'refund' ? -row.tx.amount : row.tx.amount, row.crc)
}

interface Context {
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
  read: StatementSet,
  options: { merchants?: MerchantInfo[]; crcPerUsd?: number; rates?: Record<string, number> } = {},
): WrappedData {
  const loaded = usableSet(read)
  const { year, set } = inDominantYear(loaded)
  const rate = options.crcPerUsd ?? DEFAULT_CRC_PER_USD
  const converter = new Converter(options.rates, rate)
  const toCrc = (tx: Transaction) => converter.toCrc(tx)
  const accounts = new Map(set.accounts.map((account) => [account.id, account]))
  const isCard = (tx: Transaction) => (accounts.get(tx.accountId)?.kind ?? kindFromId(tx.accountId)) === 'credit-card'

  const coverage = buildCoverage(set)
  // Every dollar amount is looked up once here, so `converter.kind` covers all of them.
  for (const tx of set.transactions) if (tx.currency === 'USD') converter.rate(tx.date)

  const fromAi = new Map((options.merchants ?? []).map((info) => [info.key, info]))
  const groups = groupMerchants(set, rate)
  const infoByTx = new Map<Transaction, { merchant: MerchantInfo; local: MerchantInfo }>()
  for (const group of groups.values()) {
    const ai = fromAi.get(group.key)
    const local = resolveMerchant(group, undefined)
    const merchant = ai ? resolveMerchant(group, ai) : local
    for (const tx of group.rows) infoByTx.set(tx, { merchant, local })
  }
  const rows: SpendRow[] = []
  for (const tx of set.transactions) {
    if (!isSpendRow(tx)) continue
    rows.push({ tx, ...infoByTx.get(tx)!, crc: tx.kind === 'refund' ? -toCrc(tx) : toCrc(tx) })
  }
  const purchases = rows.filter((row) => row.tx.kind === 'purchase')

  const spentSum = emptySum()
  for (const row of rows) addRow(spentSum, row)
  const spent = toDual(spentSum)
  const coveredDays = dayNumber(coverage.to) - dayNumber(coverage.from) + 1
  const totals: Totals = {
    activeDays: new Set(purchases.map((row) => row.tx.date)).size,
    mostInADay: mostInADay(purchases),
    purchases: purchases.length,
    merchants: new Set(purchases.map((row) => row.merchant.key)).size,
    spent,
    spentPerDayCrc: round2(spent.totalCrc / coveredDays),
    averageTicketCrc: purchases.length ? round2(purchases.reduce((sum, row) => sum + row.crc, 0) / purchases.length) : 0,
  }

  const context: Context = { rows, purchases, spentCrc: spent.totalCrc, coverage }
  const hasPurchases = purchases.length > 0
  const bankRows = set.transactions.filter((tx) => !isCard(tx))
  const income = classifyIncome(bankRows)

  const ranked = hasPurchases ? rankMerchants(context) : []
  const merchants = hasPurchases ? buildMerchants(ranked) : null
  const categories = hasPurchases ? buildCategories(context, ranked) : null
  const travel = hasPurchases ? buildTravel(context) : null
  const sinpe = buildSinpe(bankRows, toCrc, set)

  const data: WrappedData = {
    year,
    banks: banksOf(loaded),
    firstName: firstName(set),
    fx: converter.kind,
    crcPerUsd: converter.meanRate(coverage.to),
    coverage,
    totals,
    merchants,
    categories,
    months: hasPurchases ? buildMonths(context) : null,
    weekdays: hasPurchases ? buildWeekdays(context) : null,
    extremes: hasPurchases ? buildExtremes(context) : null,
    bigNight: hasPurchases ? buildBigNight(context) : null,
    subscriptions: hasPurchases ? buildSubscriptions(context) : null,
    travel,
    cards: hasPurchases ? buildCards(context, set) : null,
    quiz: null,
    sinpe,
    people: buildPeople(bankRows, set, toCrc),
    salary: buildSalary(income, toCrc, (dates) => paydayEffect(context, dates)),
    deductions: buildDeductions(income, toCrc),
    bankCosts: buildBankCosts(set, year, isCard, toCrc),
    rewards: buildRewards(set, year, cardSpend(loaded, (date) => converter.rate(date)), toCrc),
    persona: { title: '', reason: '' },
    narrative: null,
  }
  data.quiz = buildQuiz(data)
  data.persona = buildPersona(data)
  return data
}

/**
 * Every card spend row loaded, dated and signed, in colones-equivalent: the
 * rewards estimate covers statement periods that may start in the year before.
 */
function cardSpend(loaded: StatementSet, rate: (date: string) => number): CardSpend[] {
  return loaded.transactions.filter(isSpendRow).map((tx) => {
    const crc = tx.currency === 'CRC' ? tx.amount : tx.amount * rate(tx.date)
    return { accountId: tx.accountId, date: tx.date, crc: tx.kind === 'refund' ? -crc : crc }
  })
}

/** The date with the most card purchases; the earliest one on a tie. */
function mostInADay(purchases: SpendRow[]): Totals['mostInADay'] {
  const counts = new Map<string, number>()
  for (const row of purchases) bump(counts, row.tx.date, 1)
  let best: Totals['mostInADay'] = null
  for (const [date, count] of counts) {
    if (!best || count > best.count || (count === best.count && date < best.date)) best = { date, count }
  }
  return best
}

function kindFromId(accountId: string): Account['kind'] {
  return accountId.startsWith('cc:') ? 'credit-card' : 'bank-account'
}

/** A statement's bank: a known bank by its id, an unknown one by the name its statement prints. */
interface StatementBank {
  id: BankId
  name: string
  /** Equal for the statements of one bank: the id, or the printed name for `other`. */
  key: string
}

function bankOf(statement: ParsedStatement): StatementBank {
  if (statement.bank !== 'other') return { id: statement.bank, name: BANK_NAMES[statement.bank], key: statement.bank }
  const name = statement.bankName?.trim() || BANK_NAMES.other
  return { id: 'other', name, key: `other:${plainText(name)}` }
}

/** The banks of the loaded statements: BAC first when present, then each other bank by its first statement. */
function banksOf(loaded: StatementSet): BankId[] {
  const first = new Map<string, { id: BankId; date: string }>()
  for (const statement of loaded.statements) {
    const { id, key } = bankOf(statement)
    const seen = first.get(key)
    if (!seen || statement.statementDate < seen.date) first.set(key, { id, date: statement.statementDate })
  }
  return [...first]
    .sort(([keyA, a], [keyB, b]) => (keyA === 'bac' ? -1 : keyB === 'bac' ? 1 : cmp(a.date, b.date) || cmp(keyA, keyB)))
    .map(([, { id }]) => id)
}

/** The bank each loaded account belongs to, from the statements that print it. */
function bankOfAccounts(set: StatementSet): Map<string, StatementBank> {
  const banks = new Map<string, StatementBank>()
  for (const statement of set.statements) for (const account of statement.accounts) banks.set(account.id, bankOf(statement))
  return banks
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
    statements: countSources(set.statements),
    cards: set.accounts.filter((a) => a.kind === 'credit-card').length,
    bankAccounts: set.accounts.filter((a) => a.kind === 'bank-account').length,
  }
}

/** What was loaded, as the person counts it: a statement is one; a list of transactions is one, whatever the months it covers. */
function countSources(statements: readonly ParsedStatement[]): number {
  const lists = new Set<string>()
  let documents = 0
  for (const statement of statements) {
    if (statement.source === 'table') lists.add(`${statement.fileName}|${statement.accounts[0]?.id}`)
    else documents++
  }
  return documents + lists.size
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

/** Merchants with a purchase and a name to show, by spend: the one order every ranking uses. */
function rankMerchants(context: Context): MerchantStat[] {
  const byKey = new Map<string, SpendRow[]>()
  for (const row of context.rows) {
    const list = byKey.get(row.merchant.key)
    if (list) list.push(row)
    else byKey.set(row.merchant.key, [row])
  }
  const stats: MerchantStat[] = []
  for (const [key, rows] of byKey) {
    const purchases = rows.filter((row) => row.tx.kind === 'purchase')
    const info = rows[0].merchant
    if (!purchases.length || !info.name.trim()) continue
    const sum = emptySum()
    for (const row of rows) addRow(sum, row)
    const total = toDual(sum)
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
  return stats.sort((a, b) => b.total.totalCrc - a.total.totalCrc || b.count - a.count || cmp(a.key, b.key))
}

/** How many rows a ranking keeps: the whole list for nearly everyone, and a bound for a list nobody would read to its end. */
const RANKING_SIZE = 100
const MONTH_RANKING_SIZE = 10

function toRanked(stat: MerchantStat): RankedMerchant {
  return { key: stat.key, name: stat.name, count: stat.count, totalCrc: stat.total.totalCrc }
}

function buildMerchants(ranked: MerchantStat[]): MerchantsInsight {
  const byVisits = [...ranked].sort((a, b) => b.count - a.count || b.total.totalCrc - a.total.totalCrc || cmp(a.key, b.key))
  return { bySpend: ranked.slice(0, 10), byVisits: byVisits.slice(0, 5), ranking: ranked.slice(0, RANKING_SIZE).map(toRanked) }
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

function buildCategories(context: Context, ranked: MerchantStat[]): CategoryStat[] {
  const sums = new Map<CategoryId, MoneySum>()
  const counts = new Map<CategoryId, number>()
  for (const row of context.rows) {
    const id = row.merchant.category
    let sum = sums.get(id)
    if (!sum) {
      sum = emptySum()
      sums.set(id, sum)
    }
    addRow(sum, row)
    if (row.tx.kind === 'purchase') bump(counts, id, 1)
  }
  const list: CategoryStat[] = []
  for (const [id, sum] of sums) {
    const count = counts.get(id) ?? 0
    const merchants = ranked.filter((stat) => stat.category === id)
    if (!count || !merchants.length) continue
    const total = toDual(sum)
    list.push({
      id,
      label: CATEGORY_LABELS[id],
      count,
      total,
      share: share(total.totalCrc, context.spentCrc),
      topMerchant: merchants[0].name,
      merchants: merchants.slice(0, RANKING_SIZE).map(toRanked),
    })
  }
  return list.sort((a, b) => b.total.totalCrc - a.total.totalCrc || b.count - a.count || cmp(a.id, b.id))
}

/** A month's biggest purchases: the purchase rows its total is made of, ties by date, then by name. */
function biggestPurchases(rows: SpendRow[]): RankedPurchase[] {
  return rows
    .filter((row) => row.tx.kind === 'purchase' && row.merchant.name.trim())
    .sort((a, b) => b.crc - a.crc || cmp(a.tx.date, b.tx.date) || cmp(a.merchant.name, b.merchant.name))
    .slice(0, MONTH_RANKING_SIZE)
    .map((row) => ({ date: row.tx.date, name: row.merchant.name, amount: { amount: row.tx.amount, currency: row.tx.currency }, totalCrc: round2(row.crc) }))
}

function buildMonths(context: Context): MonthsInsight {
  // The same places as `buildTravel`, so a month's trip is always one the travel story lists.
  const travel = travelRows(context)
  interface MonthSums {
    count: number
    sum: MoneySum
    rows: SpendRow[]
    merchants: Map<string, number>
    categories: Map<CategoryId, number>
    abroad: Map<string, number>
    places: Map<string, { city: string | null; country: string }>
  }
  const months = new Map<string, MonthSums>()
  for (const month of monthRange(context.coverage.from, context.coverage.to)) {
    months.set(month, { count: 0, sum: emptySum(), rows: [], merchants: new Map(), categories: new Map(), abroad: new Map(), places: new Map() })
  }
  for (const row of context.rows) {
    const month = months.get(row.tx.date.slice(0, 7))!
    if (row.tx.kind === 'purchase') {
      month.count += 1
      const place = travel.get(row)
      if (place) {
        bump(month.abroad, place.id, 1)
        month.places.set(place.id, { city: place.city, country: place.country })
      }
    }
    addRow(month.sum, row)
    month.rows.push(row)
    bump(month.merchants, row.merchant.name, row.crc)
    bump(month.categories, row.merchant.category, row.crc)
  }
  const list: MonthStat[] = [...months].map(([month, m]) => {
    // A stable sort keeps insertion order on ties, so the first entry is `argMax`'s pick.
    const ranked = m.count ? [...m.merchants].sort((a, b) => b[1] - a[1]) : []
    const abroad = argMax(m.abroad)
    return {
      month,
      count: m.count,
      spent: toDual(m.sum),
      topMerchant: ranked[0]?.[0] ?? null,
      topMerchants: ranked
        .slice(0, 3)
        .filter(([, spent], index) => index === 0 || spent > 0)
        .map(([name]) => name),
      topCategory: m.count ? argMax(m.categories) : null,
      abroad: abroad === null ? null : m.places.get(abroad)!,
      purchases: biggestPurchases(m.rows),
    }
  })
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

function buildWeekdays(context: Context): WeekdayInsight {
  const list = ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).map((weekday) => ({ weekday, count: 0, spentCrc: 0 }))
  for (const row of context.rows) {
    const entry = list[weekdayOf(row.tx.date)]
    if (row.tx.kind === 'purchase') entry.count += 1
    entry.spentCrc += row.crc
  }
  for (const entry of list) entry.spentCrc = round2(entry.spentCrc)
  const busiest = list.reduce((a, b) => (b.count > a.count || (b.count === a.count && b.spentCrc > a.spentCrc) ? b : a)).weekday
  const weekendShare = (list[5].count + list[6].count) / context.purchases.length
  return { list, busiest, weekendShare }
}

function paydayEffect(context: Context, payrollDates: string[]): PaydayEffect | null {
  if (!payrollDates.length || !context.purchases.length) return null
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
  const paydayMean = paySum / paydays.size
  const otherMean = otherSum / otherDays
  return {
    multiplier: round2(paydayMean / otherMean),
    spend: { paydayCrc: Math.round(paydayMean), otherCrc: Math.round(otherMean) },
  }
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
  const spendOf = (rows: SpendRow[]) => rows.reduce((sum, row) => sum + row.crc, 0)
  let best: { date: string; rows: SpendRow[]; spent: number } | null = null
  for (const [date, rows] of nights) {
    const spent = spendOf(rows)
    if (!best || spent > best.spent) best = { date, rows, spent }
  }
  if (!best) return null

  // One stop per merchant, in the order the statement printed them.
  const stops = new Map<string, BigNightInsight['stops'][number]>()
  for (const row of best.rows) {
    const stop = stops.get(row.merchant.key)
    if (stop) stop.crc += row.crc
    else stops.set(row.merchant.key, { name: row.merchant.name, category: row.merchant.category, crc: row.crc })
  }
  const usual = median([...nights.values()].map(spendOf))
  return {
    date: best.date,
    spentCrc: round2(best.spent),
    stops: [...stops.values()].map((stop) => ({ ...stop, crc: round2(stop.crc) })),
    outings: nights.size,
    multiple: usual > 0 ? round2(best.spent / usual) : 1,
  }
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
    for (const row of rows) addRow(sum, row)
    mergeInto(totalSum, sum)
    const currency = billed[0].tx.currency
    // A dollar price in colones at the rate of the latest charge.
    const latest = billed.reduce((a, b) => (b.tx.date > a.tx.date ? b : a))
    monthlyCrc += currency === 'CRC' ? typical : (typical * latest.crc) / latest.tx.amount
    list.push({
      merchant: rows[0].merchant.name,
      category: rows[0].merchant.category,
      typical: { amount: round2(typical), currency },
      months,
      total: toDual(sum),
    })
  }
  if (list.length < 2) return null
  list.sort((a, b) => b.total.totalCrc - a.total.totalCrc || cmp(a.merchant, b.merchant))
  return { list, total: toDual(totalSum), monthlyCrc: round2(monthlyCrc) }
}

/**
 * Where an in-person card row happened, from the row's own `Lugar`: a
 * trailing country code, or a city stub found in the gazetteer (looked up in
 * the country our rules or the merchant's usual `Lugar` give, else anywhere).
 * The AI's answer never picks the country; it may complete a city the `Lugar`
 * cut short in that same country when the gazetteer knows that city (an
 * unknown name stays out and the purchase joins the country's busiest city),
 * and its `online` flag removes the row like ours does. Null when the row is
 * online, a tax, or its `Lugar` is a billing phone or site or names no country.
 */
function wherePurchased(row: SpendRow): { country: string; city: string | null } | null {
  const { merchant, local, tx } = row
  if (merchant.online || local.online || tx.kind === 'tax' || !tx.place) return null
  if (looksOnline([tx.description], tx.place)) return null
  const where = guessPlace(tx.place, local.country)
  if (!where.country) return null
  const completed = merchant.country === where.country ? knownCity(merchant.city, where.country) : null
  return { country: where.country, city: where.city ?? completed }
}

interface PlaceAbroad {
  id: string
  city: string | null
  country: string
}

/** Days without a purchase abroad that still belong to the same trip (a day of rest, a day paid in cash). */
const TRIP_MAX_GAP_DAYS = 4
/** A trip shows purchases on at least this many distinct days… */
const TRIP_MIN_DAYS = 2
/** …and at least this many purchases: a pair of card-not-present charges is not a visit. */
const TRIP_MIN_PURCHASES = 3

const travelByRows = new WeakMap<readonly SpendRow[], Map<SpendRow, PlaceAbroad>>()

/**
 * The place abroad of every row that belongs to a trip. In-person purchases
 * abroad are grouped per country into trips: runs of purchase days at most
 * `TRIP_MAX_GAP_DAYS` apart. A trip needs `TRIP_MIN_DAYS` distinct days and
 * `TRIP_MIN_PURCHASES` purchases, and on at least half of its days the same
 * card bought nothing in person in Costa Rica (a billing address abroad shows
 * up on days spent at home). Every place visited inside a trip is listed,
 * a one-day side stop included; a place outside every trip is not. Rows that
 * name the country but no city join that country's busiest city, so a
 * country is listed by its cities or alone, never both.
 */
function travelRows(context: Context): Map<SpendRow, PlaceAbroad> {
  const known = travelByRows.get(context.rows)
  if (known) return known

  const atHome = new Set<string>()
  const abroad = new Map<SpendRow, PlaceAbroad>()
  for (const row of context.rows) {
    const where = wherePurchased(row)
    if (!where) continue
    if (where.country !== 'CR') abroad.set(row, { id: `${where.country}|${where.city ?? ''}`, city: where.city, country: where.country })
    else if (row.tx.kind === 'purchase') atHome.add(`${row.tx.accountId}|${row.tx.card ?? ''}|${row.tx.date}`)
  }

  const purchaseCount = new Map<string, number>()
  for (const [row, place] of abroad) if (row.tx.kind === 'purchase') bump(purchaseCount, place.id, 1)
  const busiest = new Map<string, PlaceAbroad>()
  for (const place of abroad.values()) {
    if (place.city === null) continue
    const best = busiest.get(place.country)
    if (!best || (purchaseCount.get(place.id) ?? 0) > (purchaseCount.get(best.id) ?? 0)) busiest.set(place.country, place)
  }
  for (const [row, place] of abroad) {
    if (place.city === null && busiest.has(place.country)) abroad.set(row, busiest.get(place.country)!)
  }

  const result = new Map<SpendRow, PlaceAbroad>()
  for (const trip of foreignTrips(abroad, atHome)) {
    for (const row of trip) result.set(row, abroad.get(row)!)
  }
  // A refund at a place a trip visited belongs to it too.
  const visited = new Set([...result.values()].map((place) => place.id))
  for (const [row, place] of abroad) if (row.tx.kind === 'refund' && visited.has(place.id)) result.set(row, place)
  travelByRows.set(context.rows, result)
  return result
}

/** The purchases of every qualifying trip, as defined on `travelRows`. */
function foreignTrips(abroad: Map<SpendRow, PlaceAbroad>, atHome: Set<string>): SpendRow[][] {
  const byCountry = new Map<string, SpendRow[]>()
  for (const [row, place] of abroad) {
    if (row.tx.kind !== 'purchase') continue
    const list = byCountry.get(place.country)
    if (list) list.push(row)
    else byCountry.set(place.country, [row])
  }
  const trips: SpendRow[][] = []
  for (const purchases of byCountry.values()) {
    purchases.sort((a, b) => cmp(a.tx.date, b.tx.date))
    let trip: SpendRow[] = []
    const close = () => {
      const days = new Set(trip.map((row) => `${row.tx.accountId}|${row.tx.card ?? ''}|${row.tx.date}`))
      const dates = new Set(trip.map((row) => row.tx.date))
      const away = [...days].filter((day) => !atHome.has(day)).length
      if (dates.size >= TRIP_MIN_DAYS && trip.length >= TRIP_MIN_PURCHASES && away * 2 >= days.size) trips.push(trip)
      trip = []
    }
    for (const row of purchases) {
      const last = trip.at(-1)
      if (last && dayNumber(row.tx.date) - dayNumber(last.tx.date) > TRIP_MAX_GAP_DAYS) close()
      trip.push(row)
    }
    close()
  }
  return trips
}

function buildTravel(context: Context): TravelInsight | null {
  const places = new Map<string, { city: string | null; country: string; count: number; sum: MoneySum; first: string }>()
  for (const [row, where] of travelRows(context)) {
    let place = places.get(where.id)
    if (!place) {
      place = { city: where.city, country: where.country, count: 0, sum: emptySum(), first: row.tx.date }
      places.set(where.id, place)
    }
    if (row.tx.kind === 'purchase') place.count += 1
    if (row.tx.date < place.first) place.first = row.tx.date
    addRow(place.sum, row)
  }
  const list = [...places.values()]
    .sort((a, b) => cmp(a.first, b.first) || b.count - a.count)
    .map(({ city, country, count, sum, first }) => ({ city, country, count, total: toDual(sum), first }))
  if (!list.length) return null
  return { places: list, countries: new Set(list.map((place) => place.country)).size }
}

/**
 * Spend per card: each credit card, and each account whose debit card made
 * purchases. Null with fewer than two. Labels name the bank when the set holds
 * more than one, since last digits repeat across banks.
 */
function buildCards(context: Context, set: StatementSet): CardStat[] | null {
  const bankOfAccount = bankOfAccounts(set)
  const manyBanks = new Set([...bankOfAccount.values()].map((bank) => bank.key)).size > 1
  const cards: CardStat[] = []
  for (const account of set.accounts) {
    const rows = context.rows.filter((row) => row.tx.accountId === account.id)
    const purchases = rows.filter((row) => row.tx.kind === 'purchase')
    if (!purchases.length) continue
    const sum = emptySum()
    const merchants = new Map<string, number>()
    for (const row of rows) {
      addRow(sum, row)
      bump(merchants, row.merchant.name, row.crc)
    }
    const debit = account.kind === 'bank-account'
    const digits = new Map<string, number>()
    for (const row of purchases) if (row.tx.card) bump(digits, row.tx.card, 1)
    const card = argMax(digits)
    const own = debit ? (card ? `Débito ···${card.slice(-4)}` : `Débito ${account.label}`) : account.label
    // Every account comes from a statement; a set built by hand without one is BAC's.
    const bank = bankOfAccount.get(account.id) ?? { id: 'bac', name: BANK_NAMES.bac }
    const total = toDual(sum)
    cards.push({
      accountId: account.id,
      label: manyBanks ? `${bank.name} · ${own}` : own,
      bank: bank.id,
      ...(bank.id === 'other' ? { bankName: bank.name } : {}),
      kind: debit ? 'debit' : 'credit',
      ...(account.brand ? { brand: account.brand } : {}),
      ...(account.loyaltyPlan ? { loyaltyPlan: account.loyaltyPlan } : {}),
      count: purchases.length,
      total,
      share: share(total.totalCrc, context.spentCrc),
      topMerchant: argMax(merchants),
    })
  }
  if (cards.length < 2) return null
  return cards.sort((a, b) => b.total.totalCrc - a.total.totalCrc || cmp(a.accountId, b.accountId))
}

/** Words people do type but that say nothing worth showing. */
const EMPTY_MEMO = /^(?:dinero|plata|varios)$/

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
    const text = writtenMemo(tx.detail)
    if (!text) {
      blank += 1
      continue
    }
    const norm = normaliseMemo(text)
    if (norm.length < 3 || /^\d+$/.test(norm.replace(/ /g, '')) || EMPTY_MEMO.test(norm)) continue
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
      return { detail: writtenMemo(tx.detail)!, amount: tx.amount, direction: tx.direction, date: tx.date }
    })

  return {
    sent,
    received,
    favouriteAmount,
    biggest: {
      amount: biggest.amount,
      direction: biggest.direction,
      date: biggest.date,
      ...(writtenMemo(biggest.detail) ? { detail: writtenMemo(biggest.detail) } : {}),
    },
    memos,
    blankShare: blank / rows.length,
    cashWithdrawals: bankRows.filter((tx) => tx.kind === 'cash-withdrawal' && tx.direction === 'out').length,
  }
}
