import { CATEGORY_IDS } from '../src/insights/types.ts'
import type { CategoryId } from '../src/insights/types.ts'
import { MAX_MERCHANTS_PER_REQUEST } from '../src/ai/types.ts'
import type { Digest, EnrichRequest, MerchantQuery, NarrateRequest, Tone } from '../src/ai/types.ts'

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

const TONES: readonly Tone[] = ['hype', 'roast']
const CATEGORY_SET: ReadonlySet<string> = new Set(CATEGORY_IDS)
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/

export function parseNarrateRequest(body: unknown): NarrateRequest {
  if (!isRecord(body)) throw new BadRequest('body must be an object')
  if (!TONES.includes(body.tone as Tone)) throw new BadRequest('tone must be hype or roast')
  return { digest: parseDigest(body.digest), tone: body.tone as Tone }
}

function parseDigest(value: unknown): Digest {
  if (!isRecord(value)) throw new BadRequest('digest must be an object')
  const d = value
  const totals = object(d.totals, 'totals')
  return {
    year: int(d.year, 2000, 2100, 'year'),
    months: int(d.months, 0, LIMITS.monthly, 'months'),
    totals: {
      purchases: amount(totals.purchases, 'totals.purchases'),
      merchants: amount(totals.merchants, 'totals.merchants'),
      spentCrc: amount(totals.spentCrc, 'totals.spentCrc'),
      averageTicketCrc: amount(totals.averageTicketCrc, 'totals.averageTicketCrc'),
      activeDays: int(totals.activeDays, 0, 800, 'totals.activeDays'),
    },
    topMerchants: list(d.topMerchants, LIMITS.topMerchants, 'topMerchants').map((item, i) => {
      const at = `topMerchants[${i}]`
      const m = object(item, at)
      return {
        name: text(m.name, LIMITS.nameLength, `${at}.name`),
        category: category(m.category, `${at}.category`),
        count: amount(m.count, `${at}.count`),
        spentCrc: amount(m.spentCrc, `${at}.spentCrc`),
      }
    }),
    mostVisited: list(d.mostVisited, LIMITS.mostVisited, 'mostVisited').map((item, i) => {
      const m = object(item, `mostVisited[${i}]`)
      return { name: text(m.name, LIMITS.nameLength, `mostVisited[${i}].name`), count: amount(m.count, `mostVisited[${i}].count`) }
    }),
    categories: list(d.categories, LIMITS.categories, 'categories').map((item, i) => {
      const at = `categories[${i}]`
      const c = object(item, at)
      return {
        id: category(c.id, `${at}.id`),
        label: text(c.label, LIMITS.labelLength, `${at}.label`),
        count: amount(c.count, `${at}.count`),
        share: ratio(c.share, `${at}.share`),
      }
    }),
    monthly: list(d.monthly, LIMITS.monthly, 'monthly').map((item, i) => {
      const at = `monthly[${i}]`
      const m = object(item, at)
      const month = text(m.month, 7, `${at}.month`)
      if (!MONTH.test(month)) throw new BadRequest(`${at}.month must be YYYY-MM`)
      return {
        month,
        spentCrc: amount(m.spentCrc, `${at}.spentCrc`),
        topMerchant: m.topMerchant === null ? null : text(m.topMerchant, LIMITS.nameLength, `${at}.topMerchant`),
        topCategory: m.topCategory === null ? null : category(m.topCategory, `${at}.topCategory`),
        merchants: list(m.merchants, LIMITS.monthMerchants, `${at}.merchants`).map((name, j) =>
          text(name, LIMITS.nameLength, `${at}.merchants[${j}]`),
        ),
        abroad: m.abroad === null ? null : text(m.abroad, LIMITS.nameLength, `${at}.abroad`),
      }
    }),
    busiestWeekday: d.busiestWeekday === null ? null : int(d.busiestWeekday, 0, 6, 'busiestWeekday'),
    weekendShare: d.weekendShare === null ? null : ratio(d.weekendShare, 'weekendShare'),
    paydayMultiplier: d.paydayMultiplier === null ? null : amount(d.paydayMultiplier, 'paydayMultiplier'),
    biggestPurchase: d.biggestPurchase === null ? null : biggestPurchase(d.biggestPurchase),
    bigNight: d.bigNight === null ? null : bigNight(d.bigNight),
    subscriptions: list(d.subscriptions, LIMITS.subscriptions, 'subscriptions').map((item, i) =>
      text(item, LIMITS.nameLength, `subscriptions[${i}]`),
    ),
    travel: list(d.travel, LIMITS.travel, 'travel').map((item, i) => {
      const t = object(item, `travel[${i}]`)
      return {
        city: t.city === null ? null : text(t.city, LIMITS.labelLength, `travel[${i}].city`),
        country: text(t.country, LIMITS.labelLength, `travel[${i}].country`),
      }
    }),
    sinpe: d.sinpe === null ? null : sinpe(d.sinpe),
    salary: d.salary === null ? null : salary(d.salary),
  }
}

function biggestPurchase(value: unknown): NonNullable<Digest['biggestPurchase']> {
  const b = object(value, 'biggestPurchase')
  const month = text(b.month, 7, 'biggestPurchase.month')
  if (!MONTH.test(month)) throw new BadRequest('biggestPurchase.month must be YYYY-MM')
  return {
    merchant: text(b.merchant, LIMITS.nameLength, 'biggestPurchase.merchant'),
    amountCrc: amount(b.amountCrc, 'biggestPurchase.amountCrc'),
    month,
  }
}

function bigNight(value: unknown): NonNullable<Digest['bigNight']> {
  const b = object(value, 'bigNight')
  return {
    places: list(b.places, LIMITS.bigNightPlaces, 'bigNight.places').map((item, i) =>
      text(item, LIMITS.nameLength, `bigNight.places[${i}]`),
    ),
    spentCrc: amount(b.spentCrc, 'bigNight.spentCrc'),
  }
}

function sinpe(value: unknown): NonNullable<Digest['sinpe']> {
  const s = object(value, 'sinpe')
  return {
    sent: amount(s.sent, 'sinpe.sent'),
    received: amount(s.received, 'sinpe.received'),
    blankShare: ratio(s.blankShare, 'sinpe.blankShare'),
    memos: list(s.memos, LIMITS.memos, 'sinpe.memos').map((item, i) => text(item, LIMITS.memoLength, `sinpe.memos[${i}]`)),
  }
}

function salary(value: unknown): NonNullable<Digest['salary']> {
  const s = object(value, 'salary')
  if (typeof s.raise !== 'boolean') throw new BadRequest('salary.raise must be a boolean')
  return {
    paydays: int(s.paydays, 0, 400, 'salary.paydays'),
    raise: s.raise,
    withheldShare: s.withheldShare === null ? null : ratio(s.withheldShare, 'salary.withheldShare'),
  }
}

function object(value: unknown, at: string): Record<string, unknown> {
  if (!isRecord(value)) throw new BadRequest(`${at} must be an object`)
  return value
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

function amount(value: unknown, at: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1e12) {
    throw new BadRequest(`${at} must be a non-negative number`)
  }
  return value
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
