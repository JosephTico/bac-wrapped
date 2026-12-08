import type { Digest } from '../ai/types'
import type { Narrative, WrappedData } from './types'

const OBSERVATIONS_MAX = 5

/** A question or a dare to guess or answer: no teaser asks the person anything. */
const GUESS_DARE = /adivin|a ver si|\bapost[aá]|\bcre[eé]s que\b|\?/i

/** An interrogative or pronoun closing a clause with no noun to name what is coming: `Adiviná cuántas.`, `Mirá esto.` */
const BARE_SUBJECT = /(?<!\p{L})(cu[aá]nt[oa]s?|cu[aá]l(?:es)?|esto|eso)\s*(?:[.!?…]|$)/iu

/** A remark about withholding or about what is coming, instead of suspense from the statement itself. */
const WITHHOLDING =
  /no te lo (digo|voy a decir|cuento)|ya vas a ver|ahora vas a ver|spoiler|segu[ií] mirando|esper[aá]te|aguant[aá]te|ya viene|lo que viene|te lo cuento|te lo vamos a decir|ya te lo (?:digo|decimos|cuento)|mir[aá] lo que/i

/** First sentence ends at `.`, `!` or `?` followed by more text; an ellipsis does not end it. */
const SECOND_SENTENCE = /^(.*?(?<!\.)[.!?](?!\.))\s+\S/su

/**
 * A teaser as the stories may show it: its first sentence only, or null when
 * that sentence is a question or a dare to guess, leaves its subject unnamed or
 * is a withholding remark. Always null for `quiz`: only the app knows the
 * quiz's question, so its built-in line shows. Shared with the Worker.
 */
export function cleanTeaser(story: string, text: string): string | null {
  if (story === 'quiz') return null
  const sentence = (SECOND_SENTENCE.exec(text)?.[1] ?? text).trim()
  if (!sentence || /^[\p{P}\s]*$/u.test(sentence)) return null
  if (GUESS_DARE.test(sentence) || BARE_SUBJECT.test(sentence) || WITHHOLDING.test(sentence)) return null
  return sentence
}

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
  activeDays: 800,
  paydays: 400,
  amount: 1e12,
}

/** Rounded to the nearest thousand, within 0 and the Worker's cap (a refund-only month nets below zero). */
function thousands(value: number): number {
  return Math.min(LIMITS.amount, Math.max(0, Math.round(value / 1000) * 1000))
}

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
 * The anonymous summary the narrative is written from. Colones are rounded to
 * the nearest thousand. Besides numbers it carries only merchant names,
 * category labels, places and SINPE memo texts.
 */
export function buildDigest(data: WrappedData): Digest {
  const biggest = data.extremes?.biggest
  const rate = data.crcPerUsd
  return {
    year: data.year,
    months: Math.min(data.coverage.months, LIMITS.monthly),
    totals: {
      purchases: data.totals.purchases,
      merchants: data.totals.merchants,
      spentCrc: thousands(data.totals.spent.totalCrc),
      averageTicketCrc: thousands(data.totals.averageTicketCrc),
      activeDays: Math.min(data.totals.activeDays, LIMITS.activeDays),
    },
    topMerchants: (data.merchants?.bySpend ?? [])
      .map((m) => ({ name: clip(m.name, LIMITS.nameLength), category: m.category, count: m.count, spentCrc: thousands(m.total.totalCrc) }))
      .filter((m) => m.name)
      .slice(0, LIMITS.topMerchants),
    mostVisited: (data.merchants?.byVisits ?? [])
      .map((m) => ({ name: clip(m.name, LIMITS.nameLength), count: m.count }))
      .filter((m) => m.name)
      .slice(0, LIMITS.mostVisited),
    categories: (data.categories ?? [])
      .slice(0, LIMITS.categories)
      .map((c) => ({ id: c.id, label: clip(c.label, LIMITS.labelLength), count: c.count, share: hundredths(c.share) })),
    // The most recent months when the coverage runs longer than the cap.
    monthly: (data.months?.list ?? []).slice(-LIMITS.monthly).map((m) => ({
      month: m.month,
      spentCrc: thousands(m.spent.totalCrc),
      topMerchant: m.topMerchant ? clip(m.topMerchant, LIMITS.nameLength) || null : null,
      topCategory: m.topCategory,
      merchants: names(m.topMerchants, LIMITS.monthMerchants),
      abroad: m.abroad ? clip([m.abroad.city, countryName(m.abroad.country)].filter(Boolean).join(', '), LIMITS.nameLength) || null : null,
    })),
    busiestWeekday: data.weekdays?.busiest ?? null,
    weekendShare: data.weekdays ? hundredths(data.weekdays.weekendShare) : null,
    paydayMultiplier: data.salary?.paydayMultiplier == null ? null : Math.round(data.salary.paydayMultiplier * 10) / 10,
    biggestPurchase:
      biggest && clip(biggest.merchant, LIMITS.nameLength)
        ? {
            merchant: clip(biggest.merchant, LIMITS.nameLength),
            amountCrc: thousands(biggest.money.currency === 'CRC' ? biggest.money.amount : biggest.money.amount * rate),
            month: biggest.date.slice(0, 7),
          }
        : null,
    bigNight: data.bigNight
      ? { places: names(data.bigNight.stops.map((stop) => stop.name), LIMITS.bigNightPlaces), spentCrc: thousands(data.bigNight.spentCrc) }
      : null,
    subscriptions: names((data.subscriptions?.list ?? []).map((s) => s.merchant), LIMITS.subscriptions),
    travel: (data.travel?.places ?? []).slice(0, LIMITS.travel).map((p) => ({
      city: p.city ? clip(p.city, LIMITS.labelLength) || null : null,
      country: p.country,
    })),
    sinpe: data.sinpe
      ? {
          sent: data.sinpe.sent.count,
          received: data.sinpe.received.count,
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
          paydays: Math.min(data.salary.paydays, LIMITS.paydays),
          raise: data.salary.raise !== null,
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

/**
 * The numbers copy may cite: every figure in the digest, plus the forms a
 * writer derives from it: shares as percents, colones in thousands (`250 mil`)
 * and in millions to one decimal (`1,2 millones`), and digits inside strings.
 */
function allowedNumbers(digest: Digest): Set<number> {
  const allowed = new Set<number>()
  const visit = (value: unknown): void => {
    if (typeof value === 'number') {
      allowed.add(value)
      if (value > 0 && value < 1) allowed.add(Math.round(value * 100))
      if (value >= 1000) {
        allowed.add(Math.round(value / 1000))
        allowed.add(Math.round(value / 100_000) / 10)
        allowed.add(Math.round(value / 1_000_000))
      }
    } else if (typeof value === 'string') {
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
 * Keep only copy whose every number is in the digest: drops teasers, eras,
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

  const teasers: Narrative['teasers'] = {}
  for (const [id, text] of Object.entries(narrative.teasers) as [keyof Narrative['teasers'], string | undefined][]) {
    const kept = cleanTeaser(id, clean(text))
    if (kept) teasers[id] = kept
  }
  const months = new Set(digest.monthly.map((m) => m.month))
  const eras: Narrative['eras'] = {}
  for (const [month, text] of Object.entries(narrative.eras)) {
    const kept = clean(text)
    if (kept && months.has(month)) eras[month] = kept
  }
  return {
    persona: title && reason ? { title, reason } : null,
    teasers,
    eras,
    observations: narrative.observations.map(clean).filter(Boolean).slice(0, OBSERVATIONS_MAX),
    forecast: clean(narrative.forecast) || null,
  }
}
