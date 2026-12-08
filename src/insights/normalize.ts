/**
 * Merchant keys and the heuristic guess for merchants nobody classified.
 *
 * BAC prints a card descriptor as a 25-character `Concepto` and a `Lugar`.
 * Domestic and European acquirers print `<name padded to 22><city><_country>`
 * across both columns, so the Concepto ends with the first letters of the city
 * (`FARMACIA BUENA SALUD NALA` / `JUELA_ CRI`), or `<name>_ <city>` when the
 * acquirer uses underscores (`DLC*UBER RIDES_ SAN` / `JOSE_ CRI`).
 */

import { MERCHANT_RULES } from './merchantRules'
import type { MerchantRule } from './merchantRules'
import type { CategoryId, MerchantInfo } from './types'

/** Payment processors and gateways that prefix the real merchant name. */
const PROCESSOR_PREFIX =
  /^(?:DLC|DLO|DL|D LOCAL|PF|SQ|PP|PAYPAL|CKO|STCR|NETPAY|EFEVOOPAY|MERCADOPAGO|MP|BILLPOCKET|BPK|TST|PWS|EBW|OEL|PYN|BKG|GLOBALE|SUMUP|LINK\.COM|PADDLE\.NET|IZ|SP|FS|WPY|2CO|DRI)\s*\*+\s*/

/** Shopify (`SP YOUNGLA`) and similar processors that use a space instead of a star. */
const SPACED_PROCESSOR_PREFIX = /^(?:SP|SQ|TST)\s+(?=\S{3})/

/** Rules longest pattern first, so `uber eats` is tried before `uber`. */
const RULES_BY_LENGTH: readonly MerchantRule[] = [...MERCHANT_RULES].sort((a, b) => b.pattern.length - a.pattern.length)

/**
 * The rule a cleaned, upper-case name falls under, or undefined. A prefix
 * ends on a word boundary unless the pattern itself ends in a symbol (`ue *`).
 */
function findMerchantRule(text: string): MerchantRule | undefined {
  const name = text.toLowerCase()
  return RULES_BY_LENGTH.find(({ pattern, match }) => {
    if (match === 'exact' || name.length === pattern.length) return name === pattern
    return name.startsWith(pattern) && (!/[a-z0-9]/.test(pattern.at(-1)!) || !/[a-z0-9]/.test(name[pattern.length]))
  })
}

/** `Lugar` of a domestic-format descriptor: ends in `_<country>` (`JOSE_ CRI`, `RID _ESP`). */
const DOMESTIC_PLACE = /_\s?[A-Z]{3}$/i

const LEGAL_SUFFIX = /\s+(?:S\.?\s?A\.?(?:\s?S\.?)?|S\.?A\.? DE C\.?V\.?|SA DE CV|INC\.?|LLC|LTD\.?|LIMITED|GMBH|CORP\.?|CO\.?|RL|S\.?R\.?L\.?)$/

function stripAccents(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

/** Reference-like tokens: `#14239`, `000014`, `P0ABCD1234`, `0A1B2C3D4`, `OCN00PV`. */
function isDebris(token: string): boolean {
  if (/^#\d+$/.test(token)) return true
  if (/^\d{3,}$/.test(token)) return true
  if (/^[OV]CN\w*$/.test(token)) return true
  return /\d/.test(token) && /[A-Z]/.test(token) && token.length >= 5
}

/**
 * One stable key per real-world merchant, from a card row's `description`
 * and its `place`. Uppercase ASCII, single spaces: `UBER`, `UBER EATS`,
 * `LA CONCHA DE LA LORA`. Tax rows (`IVA -<merchant>`) map to their merchant.
 */
export function normalizeMerchant(description: string, place?: string): string {
  let text = stripAccents(description).toUpperCase().replace(/\s+/g, ' ').trim()
  text = text.replace(/^IVA\s*-\s*/, '').replace(/^REFUND\s+/, '')

  if (text.includes('_')) {
    text = text.slice(0, text.indexOf('_'))
  } else if (place && DOMESTIC_PLACE.test(place.trim())) {
    // The city begins inside the Concepto: glued after a 22-character name, or
    // after the padding the parser collapsed to one space.
    if (text.length >= 25) text = text.slice(0, 22)
    else if (text.includes(' ')) text = text.slice(0, text.lastIndexOf(' '))
  }

  for (let previous = ''; previous !== text; ) {
    previous = text
    text = text.replace(PROCESSOR_PREFIX, '').replace(SPACED_PROCESSOR_PREFIX, '').replace(/^[^A-Z0-9]+/, '')
  }
  // Before the star cut and the debris filter, which can drop the brand (`GOOGLE *FI`, `GOLLO-144`).
  const early = findMerchantRule(text)
  if (early) return early.key
  const fallback = text

  // `UBER *TRIP`, `OPENAI *CHATGPT SUBSCR`, `AMAZON MKTPL*0A1B2C3D4`: the brand comes first.
  const star = text.indexOf('*')
  if (star >= 2) text = text.slice(0, star)
  else if (star >= 0) text = text.replace(/\*/g, ' ')

  text = text
    .replace(/(\D)\d{4,}$/, '$1')
    .split(' ')
    .filter((token) => token && !isDebris(token))
    .join(' ')
    // Branch markers: `COOPEALFA RL SEDE CENTRO`, `TAQUERIA EL SOL SUC NORTE`.
    .replace(/\s+(?:SEDE|SUC|SUCURSAL)\b.*$/, '')
    // Cooperatives print `COOPE ALFA` and `COOPEALFA` interchangeably.
    .replace(/^COOPE\s+/, 'COOPE')
  for (let previous = ''; previous !== text; ) {
    previous = text
    text = text.replace(/[\s.,'&/(-]+$/, '').replace(LEGAL_SUFFIX, '').trim()
  }

  const late = findMerchantRule(text)
  if (late) return late.key
  return text || fallback || stripAccents(description).toUpperCase().trim()
}

const SMALL_WORDS: Record<string, true> = Object.fromEntries(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'EL', 'Y', 'E', 'A', 'EN', 'AL', 'CON', 'POR', 'THE', 'OF', 'AND'].map((word) => [word, true]))

/** `LA CONCHA DE LA LORA` → `La Concha de la Lora`; domains stay lowercase. */
export function titleCase(text: string): string {
  return text
    .toLowerCase()
    .split(' ')
    .filter(Boolean)
    .map((word, index) => {
      if (/\.[a-z]{2,}$/.test(word)) return word
      if (index > 0 && SMALL_WORDS[word.toUpperCase()]) return word
      return word.charAt(0).toUpperCase() + word.slice(1)
    })
    .join(' ')
}

/** Online when the `Lugar` is a phone number, a URL or a billing site, or the name is a web shop. */
export function looksOnline(descriptors: readonly string[], place: string | null): boolean {
  if (place) {
    const p = place.toUpperCase().trim()
    if (/\d{3}[- .]?\d{3}[- .]?\d{4}|\d{7,}/.test(p)) return true
    if (/WWW\.|HTTP|\.(?:COM|NET|ORG|IO|AI|CO|APP|DEV)\b|\.COM\/|\/BILL|HELP|BILL\b/.test(p)) return true
    if (/^(?:EC|FAC|C)$|E-COMMERCE|ECOMMERCE|ONLINE|INTERNET|\bWEB\b/.test(p)) return true
  }
  return descriptors.some((d) => /HELP\.|WWW\.|\.COM\b|\.NET\b|\bWEB\b|EN LINEA|ONLINE|E-COMMERCE/i.test(d))
}

const ISO3_TO_ISO2: Record<string, string> = {
  CRI: 'CR', USA: 'US', MEX: 'MX', COL: 'CO', ESP: 'ES', NLD: 'NL', IRL: 'IE', GBR: 'GB', SWE: 'SE',
  PAN: 'PA', NIC: 'NI', GTM: 'GT', SLV: 'SV', HND: 'HN', PER: 'PE', CHL: 'CL', ARG: 'AR', BRA: 'BR',
  CAN: 'CA', FRA: 'FR', DEU: 'DE', ITA: 'IT', PRT: 'PT', JPN: 'JP', CHE: 'CH', BEL: 'BE', AUT: 'AT',
  DOM: 'DO', ECU: 'EC', URY: 'UY', CUB: 'CU', SGP: 'SG', HKG: 'HK', CHN: 'CN', KOR: 'KR', AUS: 'AU',
}

/** Well-known cities as printed in the `Lugar`, with their country and Spanish name. */
const CITIES: [RegExp, string, string][] = [
  [/^NEW YORK|^BROOKLYN/, 'US', 'Nueva York'],
  [/^MIAMI/, 'US', 'Miami'],
  [/^LOS ANGELES/, 'US', 'Los Ángeles'],
  [/^ORLANDO/, 'US', 'Orlando'],
  [/^MEDELLIN|^RIONEGRO/, 'CO', 'Medellín'],
  [/^BOGOTA/, 'CO', 'Bogotá'],
  [/^CARTAGENA/, 'CO', 'Cartagena'],
  [/^CIUDAD DE M|^CIUDAD DE$|^CDMX|^MEXICO( DF| CITY)?$|^CD DE MEXICO|^CUAUHTEMOC|^MIGUEL HIDALG|^BENITO JU|^ALVARO OBREG/, 'MX', 'Ciudad de México'],
  [/^MADRID/, 'ES', 'Madrid'],
  [/^BARCELONA/, 'ES', 'Barcelona'],
  [/^PANAMA/, 'PA', 'Panamá'],
  [/^SAN SALVADOR/, 'SV', 'San Salvador'],
  [/^GUATEMALA/, 'GT', 'Guatemala'],
  [/^LIMA$/, 'PE', 'Lima'],
  [/^PARIS$/, 'FR', 'París'],
  [/^LONDON$/, 'GB', 'Londres'],
  [/^TOKYO$/, 'JP', 'Tokio'],
]

/** Country and city where the cardholder was, as far as the `Lugar` tells. */
export function guessPlace(place: string | null): { country: string | null; city: string | null } {
  if (!place) return { country: null, city: null }
  const p = stripAccents(place).toUpperCase().replace(/\s+/g, ' ').trim()
  for (const [pattern, country, city] of CITIES) {
    if (pattern.test(p)) return { country, city }
  }
  const code = /(?:^|[\s_,])([A-Z]{3})$/.exec(p)?.[1]
  if (code && ISO3_TO_ISO2[code]) return { country: ISO3_TO_ISO2[code], city: null }
  return { country: null, city: null }
}

/**
 * The fallback for a merchant with no rule and no AI answer: the cleaned name
 * in title case, category `other`, and what the `Lugar` says about where.
 */
export function guessMerchant(key: string, descriptors: readonly string[], place: string | null): MerchantInfo {
  const online = looksOnline(descriptors, place)
  const where = online ? { country: null, city: null } : guessPlace(place)
  const category: CategoryId = 'other'
  return { key, name: titleCase(key), category, online, country: where.country, city: where.city }
}
