import { CATEGORY_IDS } from '../src/insights/types.ts'
import type { CategoryId } from '../src/insights/types.ts'
import { COUNT_BANDS, MAX_MERCHANTS_PER_REQUEST } from '../src/ai/types.ts'
import type { CountBand, Digest, EnrichRequest, MerchantQuery, NarrateRequest } from '../src/ai/types.ts'

/**
 * Hard caps on what a caller may send. The endpoint is public and every byte
 * becomes paid prompt tokens, so anything over a cap is rejected, not trimmed.
 */
export const LIMITS = {
  enrichBodyBytes: 48_000,
  narrateBodyBytes: 32_000,
  keyLength: 120,
  descriptorLength: 80,
  descriptorsPerMerchant: 3,
  placeLength: 60,
  nameLength: 60,
  labelLength: 40,
  topMerchants: 10,
  mostVisited: 10,
  categories: CATEGORY_IDS.length,
  monthly: 24,
  monthMerchants: 3,
  bigNightPlaces: 10,
  subscriptions: 30,
  travel: 30,
  memos: 40,
  memoLength: 80,
} as const

export class BadRequest extends Error {
  constructor(reason: string) {
    super(reason)
    this.name = 'BadRequest'
  }
}

/** The worker's one shape guard; field checks follow it at each use. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Reads a JSON body, aborting as soon as it grows past `maxBytes`. */
export async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    throw new BadRequest('content-type must be application/json')
  }
  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > maxBytes) throw new BadRequest('body too large')
  if (!request.body) throw new BadRequest('empty body')
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > maxBytes) {
      await reader.cancel()
      throw new BadRequest('body too large')
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    throw new BadRequest('body is not JSON')
  }
}

export function parseEnrichRequest(body: unknown): EnrichRequest {
  if (!isRecord(body) || !Array.isArray(body.merchants)) throw new BadRequest('merchants must be an array')
  const { merchants } = body
  if (merchants.length === 0 || merchants.length > MAX_MERCHANTS_PER_REQUEST) {
    throw new BadRequest(`merchants must hold 1 to ${MAX_MERCHANTS_PER_REQUEST} items`)
  }
  const keys = new Set<string>()
  const parsed = merchants.map((item, index): MerchantQuery => {
    const at = `merchants[${index}]`
    if (!isRecord(item)) throw new BadRequest(`${at} must be an object`)
    const key = text(item.key, LIMITS.keyLength, `${at}.key`)
    if (keys.has(key)) throw new BadRequest(`${at}.key is repeated`)
    keys.add(key)
    const descriptors = list(item.descriptors, LIMITS.descriptorsPerMerchant, `${at}.descriptors`).map((value, i) =>
      text(value, LIMITS.descriptorLength, `${at}.descriptors[${i}]`),
    )
    if (descriptors.length === 0) throw new BadRequest(`${at}.descriptors must not be empty`)
    const place = item.place === null ? null : text(item.place, LIMITS.placeLength, `${at}.place`)
    const currencies = list(item.currencies, 2, `${at}.currencies`).map((value) => {
      if (value !== 'CRC' && value !== 'USD') throw new BadRequest(`${at}.currencies must be CRC or USD`)
      return value
    })
    return { key, descriptors, place, currencies }
  })
  return { merchants: parsed }
}

const CATEGORY_SET: ReadonlySet<string> = new Set(CATEGORY_IDS)
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/

export function parseNarrateRequest(body: unknown): NarrateRequest {
  if (!isRecord(body)) throw new BadRequest('body must be an object')
  return { digest: parseDigest(body.digest) }
}

/** Every key the digest may hold: anything else (an amount from an old client) is rejected. */
const DIGEST_KEYS = ['year', 'months', 'totals', 'topMerchants', 'mostVisited', 'categories', 'monthly', 'peakMonth', 'quietestMonth', 'weekdays', 'paydayMultiplier', 'biggestPurchase', 'bigNight', 'subscriptions', 'travel', 'sinpe', 'salary']

function parseDigest(value: unknown): Digest {
  const d = exact(value, DIGEST_KEYS, 'digest')
  const totals = exact(d.totals, ['purchases', 'merchants', 'activeDayShare'], 'totals')
  return {
    year: int(d.year, 2000, 2100, 'year'),
    months: int(d.months, 0, LIMITS.monthly, 'months'),
    totals: {
      purchases: band(totals.purchases, 'totals.purchases'),
      merchants: band(totals.merchants, 'totals.merchants'),
      activeDayShare: share(totals.activeDayShare, 'totals.activeDayShare'),
    },
    topMerchants: list(d.topMerchants, LIMITS.topMerchants, 'topMerchants').map((item, i) => {
      const at = `topMerchants[${i}]`
      const m = exact(item, ['name', 'category', 'visits', 'spendShare'], at)
      return {
        name: text(m.name, LIMITS.nameLength, `${at}.name`),
        category: category(m.category, `${at}.category`),
        visits: band(m.visits, `${at}.visits`),
        spendShare: share(m.spendShare, `${at}.spendShare`),
      }
    }),
    mostVisited: list(d.mostVisited, LIMITS.mostVisited, 'mostVisited').map((item, i) => {
      const at = `mostVisited[${i}]`
      const m = exact(item, ['name', 'visits'], at)
      return { name: text(m.name, LIMITS.nameLength, `${at}.name`), visits: band(m.visits, `${at}.visits`) }
    }),
    categories: list(d.categories, LIMITS.categories, 'categories').map((item, i) => {
      const at = `categories[${i}]`
      const c = exact(item, ['id', 'label', 'purchases', 'spendShare'], at)
      return {
        id: category(c.id, `${at}.id`),
        label: text(c.label, LIMITS.labelLength, `${at}.label`),
        purchases: band(c.purchases, `${at}.purchases`),
        spendShare: share(c.spendShare, `${at}.spendShare`),
      }
    }),
    monthly: list(d.monthly, LIMITS.monthly, 'monthly').map((item, i) => {
      const at = `monthly[${i}]`
      const m = exact(item, ['month', 'spendShare', 'topMerchant', 'topCategory', 'merchants', 'abroad'], at)
      return {
        month: month(m.month, `${at}.month`),
        spendShare: share(m.spendShare, `${at}.spendShare`),
        topMerchant: m.topMerchant === null ? null : text(m.topMerchant, LIMITS.nameLength, `${at}.topMerchant`),
        topCategory: m.topCategory === null ? null : category(m.topCategory, `${at}.topCategory`),
        merchants: list(m.merchants, LIMITS.monthMerchants, `${at}.merchants`).map((name, j) =>
          text(name, LIMITS.nameLength, `${at}.merchants[${j}]`),
        ),
        abroad: m.abroad === null ? null : text(m.abroad, LIMITS.nameLength, `${at}.abroad`),
      }
    }),
    peakMonth: d.peakMonth === null ? null : month(d.peakMonth, 'peakMonth'),
    quietestMonth: d.quietestMonth === null ? null : month(d.quietestMonth, 'quietestMonth'),
    weekdays: d.weekdays === null ? null : weekdays(d.weekdays),
    paydayMultiplier: d.paydayMultiplier === null ? null : multiple(d.paydayMultiplier, 'paydayMultiplier'),
    biggestPurchase: d.biggestPurchase === null ? null : biggestPurchase(d.biggestPurchase),
    bigNight: d.bigNight === null ? null : bigNight(d.bigNight),
    subscriptions: list(d.subscriptions, LIMITS.subscriptions, 'subscriptions').map((item, i) =>
      text(item, LIMITS.nameLength, `subscriptions[${i}]`),
    ),
    travel: list(d.travel, LIMITS.travel, 'travel').map((item, i) => {
      const t = exact(item, ['city', 'country'], `travel[${i}]`)
      return {
        city: t.city === null ? null : text(t.city, LIMITS.labelLength, `travel[${i}].city`),
        country: text(t.country, LIMITS.labelLength, `travel[${i}].country`),
      }
    }),
    sinpe: d.sinpe === null ? null : sinpe(d.sinpe),
    salary: d.salary === null ? null : salary(d.salary),
  }
}

function weekdays(value: unknown): NonNullable<Digest['weekdays']> {
  const w = exact(value, ['shares', 'busiest', 'weekendShare'], 'weekdays')
  const shares = list(w.shares, 7, 'weekdays.shares').map((item, i) => share(item, `weekdays.shares[${i}]`))
  if (shares.length !== 7) throw new BadRequest('weekdays.shares must hold seven shares')
  return { shares, busiest: int(w.busiest, 0, 6, 'weekdays.busiest'), weekendShare: share(w.weekendShare, 'weekdays.weekendShare') }
}

function biggestPurchase(value: unknown): NonNullable<Digest['biggestPurchase']> {
  const b = exact(value, ['merchant', 'spendShare', 'month'], 'biggestPurchase')
  return {
    merchant: text(b.merchant, LIMITS.nameLength, 'biggestPurchase.merchant'),
    spendShare: share(b.spendShare, 'biggestPurchase.spendShare'),
    month: month(b.month, 'biggestPurchase.month'),
  }
}

function bigNight(value: unknown): NonNullable<Digest['bigNight']> {
  const b = exact(value, ['places', 'multiple'], 'bigNight')
  return {
    places: list(b.places, LIMITS.bigNightPlaces, 'bigNight.places').map((item, i) =>
      text(item, LIMITS.nameLength, `bigNight.places[${i}]`),
    ),
    multiple: multiple(b.multiple, 'bigNight.multiple'),
  }
}

function sinpe(value: unknown): NonNullable<Digest['sinpe']> {
  const s = exact(value, ['sent', 'received', 'blankShare', 'memos'], 'sinpe')
  return {
    sent: band(s.sent, 'sinpe.sent'),
    received: band(s.received, 'sinpe.received'),
    blankShare: share(s.blankShare, 'sinpe.blankShare'),
    memos: list(s.memos, LIMITS.memos, 'sinpe.memos').map((item, i) => text(item, LIMITS.memoLength, `sinpe.memos[${i}]`)),
  }
}

function salary(value: unknown): NonNullable<Digest['salary']> {
  const s = exact(value, ['paydays', 'raise', 'withheldShare'], 'salary')
  let raise: NonNullable<Digest['salary']>['raise'] = null
  if (s.raise !== null) {
    const r = exact(s.raise, ['month', 'percent'], 'salary.raise')
    raise = { month: month(r.month, 'salary.raise.month'), percent: int(r.percent, 0, 1000, 'salary.raise.percent') }
  }
  return {
    paydays: band(s.paydays, 'salary.paydays'),
    raise,
    withheldShare: s.withheldShare === null ? null : share(s.withheldShare, 'salary.withheldShare'),
  }
}

/** An object holding only the given keys, each present. */
function exact(value: unknown, keys: readonly string[], at: string): Record<string, unknown> {
  if (!isRecord(value)) throw new BadRequest(`${at} must be an object`)
  // The unknown key is not echoed: error messages are logged and must not carry client text.
  if (Object.keys(value).some((key) => !keys.includes(key))) throw new BadRequest(`${at} has a field that is not allowed`)
  for (const key of keys) if (!(key in value)) throw new BadRequest(`${at}.${key} is missing`)
  return value
}

const BANDS: ReadonlySet<string> = new Set(COUNT_BANDS)

function band(value: unknown, at: string): CountBand {
  if (typeof value !== 'string' || !BANDS.has(value)) throw new BadRequest(`${at} must be a count band`)
  return value as CountBand
}

/** A fraction of 1 rounded to the whole percent: finer precision is not needed and is not accepted. */
function share(value: unknown, at: string): number {
  const fraction = ratio(value, at)
  if (Math.abs(fraction * 100 - Math.round(fraction * 100)) > 1e-6) throw new BadRequest(`${at} must be a whole percent`)
  return fraction
}

/** A ratio with at most one decimal, up to a thousand. */
function multiple(value: unknown, at: string): number {
  if (typeof value !== 'number' || !(value >= 0 && value <= 1000) || Math.abs(value * 10 - Math.round(value * 10)) > 1e-6) {
    throw new BadRequest(`${at} must be a ratio with one decimal`)
  }
  return value
}

function month(value: unknown, at: string): string {
  const key = text(value, 7, at)
  if (!MONTH.test(key)) throw new BadRequest(`${at} must be YYYY-MM`)
  return key
}

function list(value: unknown, max: number, at: string): unknown[] {
  if (!Array.isArray(value)) throw new BadRequest(`${at} must be an array`)
  if (value.length > max) throw new BadRequest(`${at} holds more than ${max} items`)
  return value
}

function text(value: unknown, max: number, at: string): string {
  if (typeof value !== 'string') throw new BadRequest(`${at} must be a string`)
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > max) throw new BadRequest(`${at} must be 1 to ${max} characters`)
  return trimmed
}

function int(value: unknown, min: number, max: number, at: string): number {
  if (!Number.isInteger(value) || (value as number) < min || (value as number) > max) {
    throw new BadRequest(`${at} must be an integer from ${min} to ${max}`)
  }
  return value as number
}

function ratio(value: unknown, at: string): number {
  if (typeof value !== 'number' || !(value >= 0 && value <= 1)) throw new BadRequest(`${at} must be from 0 to 1`)
  return value
}

function category(value: unknown, at: string): CategoryId {
  if (typeof value !== 'string' || !CATEGORY_SET.has(value)) throw new BadRequest(`${at} is not a category`)
  return value as CategoryId
}
