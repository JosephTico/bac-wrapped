import { COUNT_BANDS } from '../ai/types'
import type { CountBand, Digest } from '../ai/types'
import type { Narrative, WrappedData } from './types'

const OBSERVATIONS_MAX = 5

/** Mirrors the Worker's `LIMITS` in `worker/validate.ts`: a digest over them is rejected. */
const LIMITS = {
  topMerchants: 10,
  mostVisited: 10,
  categories: 20,
  monthly: 24,
  monthMerchants: 3,
  bigNightPlaces: 10,
  subscriptions: 30,
  travel: 30,
  memos: 40,
  memoLength: 80,
  nameLength: 60,
  labelLength: 40,
}

/** The band an exact count falls in. */
export function countBand(count: number): CountBand {
  if (count <= 0) return '0'
  if (count === 1) return '1'
  if (count <= 5) return '2-5'
  if (count <= 20) return '6-20'
  if (count <= 50) return '21-50'
  if (count <= 100) return '51-100'
  if (count <= 200) return '101-200'
  if (count <= 500) return '201-500'
  if (count <= 1000) return '501-1000'
  return '1000+'
}

/** One decimal, at least 0. */
function tenths(value: number): number {
  return Math.max(0, Math.round(value * 10) / 10)
}

const DAY_MS = 86_400_000

/** A fraction rounded to two decimals and kept within 0–1. */
function hundredths(value: number): number {
  return Math.min(1, Math.max(0, Math.round(value * 100) / 100))
}

function clip(text: string, max: number): string {
  return text.trim().slice(0, max).trim()
}

function names(list: string[], max: number): string[] {
  return list.map((name) => clip(name, LIMITS.nameLength)).filter(Boolean).slice(0, max)
}

const COUNTRY_NAMES = new Intl.DisplayNames(['es'], { type: 'region' })

/** `ES` → `España`; the code itself when the runtime does not know it. */
function countryName(code: string): string {
  return COUNTRY_NAMES.of(code) ?? code
}

/**
 * The anonymous summary the narrative is written from: no amount of money and
 * no exact count of transactions leave the device. Sizes become shares of the
 * year's spend (whole percent), ratios and count bands; besides those it holds
 * merchant names, category labels, the places of trips and SINPE notes.
 */
export function buildDigest(data: WrappedData): Digest {
  const biggest = data.extremes?.biggest
  const spent = data.totals.spent.totalCrc
  const ofSpend = (crc: number) => (spent > 0 ? hundredths(crc / spent) : 0)
  const coveredDays = Math.max(1, Math.round((Date.parse(data.coverage.to) - Date.parse(data.coverage.from)) / DAY_MS) + 1)
  // The most recent months when the coverage runs longer than the cap.
  const months = (data.months?.list ?? []).slice(-LIMITS.monthly)
  const listed = new Set(months.map((m) => m.month))
  const weekdayTotal = data.weekdays?.list.reduce((sum, d) => sum + d.count, 0) ?? 0
  return {
    year: data.year,
    months: Math.min(data.coverage.months, LIMITS.monthly),
    totals: {
      purchases: countBand(data.totals.purchases),
      merchants: countBand(data.totals.merchants),
      activeDayShare: hundredths(data.totals.activeDays / coveredDays),
    },
    topMerchants: (data.merchants?.bySpend ?? [])
      .map((m) => ({ name: clip(m.name, LIMITS.nameLength), category: m.category, visits: countBand(m.count), spendShare: ofSpend(m.total.totalCrc) }))
      .filter((m) => m.name)
      .slice(0, LIMITS.topMerchants),
    mostVisited: (data.merchants?.byVisits ?? [])
      .map((m) => ({ name: clip(m.name, LIMITS.nameLength), visits: countBand(m.count) }))
      .filter((m) => m.name)
      .slice(0, LIMITS.mostVisited),
    categories: (data.categories ?? [])
      .slice(0, LIMITS.categories)
      .map((c) => ({ id: c.id, label: clip(c.label, LIMITS.labelLength), purchases: countBand(c.count), spendShare: hundredths(c.share) })),
    monthly: months.map((m) => ({
      month: m.month,
      spendShare: ofSpend(m.spent.totalCrc),
      topMerchant: m.topMerchant ? clip(m.topMerchant, LIMITS.nameLength) || null : null,
      topCategory: m.topCategory,
      merchants: names(m.topMerchants, LIMITS.monthMerchants),
      abroad: m.abroad ? clip([m.abroad.city, countryName(m.abroad.country)].filter(Boolean).join(', '), LIMITS.nameLength) || null : null,
    })),
    peakMonth: data.months && listed.has(data.months.peak) ? data.months.peak : null,
    quietestMonth: data.months && listed.has(data.months.quietest) ? data.months.quietest : null,
    weekdays:
      data.weekdays && weekdayTotal > 0
        ? {
            shares: data.weekdays.list.map((d) => hundredths(d.count / weekdayTotal)),
            busiest: data.weekdays.busiest,
            weekendShare: hundredths(data.weekdays.weekendShare),
          }
        : null,
    paydayMultiplier: data.salary?.paydayMultiplier == null ? null : tenths(data.salary.paydayMultiplier),
    biggestPurchase:
      biggest && clip(biggest.merchant, LIMITS.nameLength)
        ? {
            merchant: clip(biggest.merchant, LIMITS.nameLength),
            spendShare: ofSpend(biggest.money.currency === 'CRC' ? biggest.money.amount : biggest.money.amount * data.crcPerUsd),
            month: biggest.date.slice(0, 7),
          }
        : null,
    bigNight: data.bigNight
      ? { places: names(data.bigNight.stops.map((stop) => stop.name), LIMITS.bigNightPlaces), multiple: tenths(data.bigNight.multiple) }
      : null,
    subscriptions: names((data.subscriptions?.list ?? []).map((s) => s.merchant), LIMITS.subscriptions),
    travel: (data.travel?.places ?? []).slice(0, LIMITS.travel).map((p) => ({
      city: p.city ? clip(p.city, LIMITS.labelLength) || null : null,
      country: p.country,
    })),
    sinpe: data.sinpe
      ? {
          sent: countBand(data.sinpe.sent.count),
          received: countBand(data.sinpe.received.count),
          blankShare: hundredths(data.sinpe.blankShare),
          memos: data.sinpe.memos
            // Real memos often end in a phone number: `Comida-60000000`.
            .map((m) => clip(m.detail.replace(/\d{6,}/g, '').replace(/[\s\-_.,:;]+$/, ''), LIMITS.memoLength))
            .filter((memo) => memo && !looksLikeName(memo, data.firstName))
            .slice(0, LIMITS.memos),
        }
      : null,
    salary: data.salary
      ? {
          paydays: countBand(data.salary.paydays),
          raise: data.salary.raise ? { month: data.salary.raise.month, percent: Math.round(data.salary.raise.change * 100) } : null,
          withheldShare: data.deductions ? hundredths(data.deductions.share) : null,
        }
      : null,
  }
}

/** A word that reads as part of a name: `Maria`, `SOLIS`, `O'Neil`, an initial `F.`. */
const NAME_WORD = /^(?:\p{Lu}[\p{Ll}'’]+|\p{Lu}{2,}|\p{Lu}\.?)$/u
const NAME_CONNECTOR = /^(?:de|del|la|las|los|y)$/

function fold(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

/**
 * True for a memo that may be a person's name, which must not leave the
 * device: two to four capitalised or all-caps words (`Maria Fernanda Solis`,
 * and by design `ENTRADAS CONCIERTO`), or any memo naming the holder.
 */
function looksLikeName(memo: string, firstName: string | null): boolean {
  const words = memo.split(/[\s_]+/).filter(Boolean)
  if (firstName && words.some((word) => fold(word.replace(/[^\p{L}]/gu, '')) === fold(firstName))) return true
  const named = words.filter((word) => !NAME_CONNECTOR.test(word))
  return named.length >= 2 && named.length <= 4 && named.every((word) => NAME_WORD.test(word))
}

/** A number as it may appear in copy: `1 250 000`, `1.250.000`, `1,250,000`, `23`, `1,5`. */
const NUMBER_IN_TEXT = /\d+(?:[.,\s\u00a0\u202f]\d{3})*(?:[.,]\d+)?/g

/** Every value a written number may stand for: grouped thousands, or a decimal with either mark. */
function readNumbers(text: string): number[][] {
  const found: number[][] = []
  for (const [token] of text.matchAll(NUMBER_IN_TEXT)) {
    const digits = token.replace(/[^\d]/g, '')
    const readings = [Number(digits)]
    const decimal = /^(\d+)[.,](\d{1,2})$/.exec(token)
    if (decimal) readings.push(Number(`${decimal[1]}.${decimal[2]}`))
    found.push(readings)
  }
  return found
}

const BAND_LABELS: ReadonlySet<string> = new Set(COUNT_BANDS)

/**
 * The numbers copy may cite: every figure in the digest (shares also as
 * percents) and digits inside names; band labels excluded.
 */
function allowedNumbers(digest: Digest): Set<number> {
  const allowed = new Set<number>()
  const visit = (value: unknown): void => {
    if (typeof value === 'number') {
      allowed.add(value)
      if (value > 0 && value < 1) allowed.add(Math.round(value * 100))
    } else if (typeof value === 'string') {
      // A band such as `21-50` is a range, not a figure copy may cite.
      if (BAND_LABELS.has(value)) return
      for (const readings of readNumbers(value)) for (const reading of readings) allowed.add(reading)
    } else if (Array.isArray(value)) {
      for (const item of value) visit(item)
    } else if (value && typeof value === 'object') {
      for (const item of Object.values(value)) visit(item)
    }
  }
  visit(digest)
  // The forecast is about next year by definition.
  allowed.add(digest.year + 1)
  return allowed
}

/**
 * Keep only copy whose every number is in the digest: drops eras,
 * observations, the persona and the forecast when they cite anything else,
 * eras for months the digest does not list, trims every string and keeps at
 * most five observations. A dropped persona or forecast becomes null.
 */
export function sanitizeNarrative(narrative: Narrative, digest: Digest): Narrative {
  const allowed = allowedNumbers(digest)
  const grounded = (text: string) => readNumbers(text).every((readings) => readings.some((n) => allowed.has(n)))
  const clean = (text: string | null | undefined) => {
    const trimmed = text?.trim() ?? ''
    return trimmed && grounded(trimmed) ? trimmed : ''
  }
  const title = clean(narrative.persona?.title)
  const reason = clean(narrative.persona?.reason)

  const months = new Set(digest.monthly.map((m) => m.month))
  const eras: Narrative['eras'] = {}
  for (const [month, text] of Object.entries(narrative.eras)) {
    const kept = clean(text)
    if (kept && months.has(month)) eras[month] = kept
  }
  return {
    persona: title && reason ? { title, reason } : null,
    eras,
    observations: narrative.observations.map(clean).filter(Boolean).slice(0, OBSERVATIONS_MAX),
    forecast: clean(narrative.forecast) || null,
  }
}
