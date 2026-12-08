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
  return descriptors.some((d) => /HELP\.|WWW\.|\.COM\b|\.NET\b|\.CR\b|\bWEB\b|EN LINEA|ONLINE|E-COMMERCE/i.test(d))
}

const ISO3_TO_ISO2: Record<string, string> = {
  CRI: 'CR', USA: 'US', MEX: 'MX', COL: 'CO', ESP: 'ES', NLD: 'NL', IRL: 'IE', GBR: 'GB', SWE: 'SE',
  PAN: 'PA', NIC: 'NI', GTM: 'GT', SLV: 'SV', HND: 'HN', PER: 'PE', CHL: 'CL', ARG: 'AR', BRA: 'BR',
  CAN: 'CA', FRA: 'FR', DEU: 'DE', ITA: 'IT', PRT: 'PT', JPN: 'JP', CHE: 'CH', BEL: 'BE', AUT: 'AT',
  DOM: 'DO', ECU: 'EC', URY: 'UY', CUB: 'CU', SGP: 'SG', HKG: 'HK', CHN: 'CN', KOR: 'KR', AUS: 'AU',
}

/**
 * Cities Costa Ricans travel to, by country: the Spanish name, then every way
 * the `Lugar` prints it (accents stripped, upper case), boroughs and airports'
 * towns included. Within a country the most visited comes first.
 */
const GAZETTEER: Record<string, [name: string, ...printed: string[]][]> = {
  US: [
    ['Nueva York', 'NEW YORK', 'NYC', 'BROOKLYN', 'MANHATTAN', 'QUEENS', 'BRONX', 'LONG ISLAND CITY'],
    ['Miami', 'MIAMI', 'MIAMI BEACH', 'DORAL', 'CORAL GABLES'],
    ['Orlando', 'ORLANDO', 'KISSIMMEE', 'LAKE BUENA VISTA'],
    ['Los Ángeles', 'LOS ANGELES'],
    ['Las Vegas', 'LAS VEGAS'],
    ['Fort Lauderdale', 'FORT LAUDERDALE', 'FT LAUDERDALE'],
    ['Houston', 'HOUSTON'],
    ['San Francisco', 'SAN FRANCISCO'],
    ['Washington', 'WASHINGTON'],
    ['Chicago', 'CHICAGO'],
    ['Boston', 'BOSTON'],
    ['Atlanta', 'ATLANTA'],
    ['Dallas', 'DALLAS'],
  ],
  MX: [
    ['Ciudad de México', 'CIUDAD DE MEXICO', 'CIUDAD DE', 'MEXICO', 'MEXICO DF', 'MEXICO D.F.', 'MEXICO CITY', 'CDMX', 'CD DE MEXICO', 'CD MEXICO', 'CUAUHTEMOC', 'CUAUHT', 'MIGUEL HIDALGO', 'BENITO JUAREZ', 'ALVARO OBREGON', 'COYOACAN'],
    ['Cancún', 'CANCUN'],
    ['Cancún', 'CANCUN'],
    ['Guadalajara', 'GUADALAJARA'],
    ['Monterrey', 'MONTERREY'],
    ['Playa del Carmen', 'PLAYA DEL CARMEN'],
    ['Tulum', 'TULUM'],
  ],
  CO: [
    ['Bogotá', 'BOGOTA', 'BOGOTA DC', 'BOGOTA D.C.'],
    ['Medellín', 'MEDELLIN', 'RIONEGRO', 'ENVIGADO', 'SABANETA', 'ITAGUI'],
    ['Cartagena', 'CARTAGENA'],
    ['Cali', 'CALI'],
    ['Barranquilla', 'BARRANQUILLA'],
    ['Santa Marta', 'SANTA MARTA'],
  ],
  PA: [['Ciudad de Panamá', 'PANAMA', 'CIUDAD DE PANAMA', 'PANAMA CITY']],
  ES: [
    ['Madrid', 'MADRID'],
    ['Barcelona', 'BARCELONA'],
    ['Sevilla', 'SEVILLA'],
    ['Valencia', 'VALENCIA'],
    ['Segovia', 'SEGOVIA'],
    ['Toledo', 'TOLEDO'],
    ['Málaga', 'MALAGA'],
    ['Bilbao', 'BILBAO'],
    ['Granada', 'GRANADA'],
  ],
  GT: [['Ciudad de Guatemala', 'GUATEMALA', 'CIUDAD DE GUATEMALA'], ['Antigua', 'ANTIGUA GUATEMALA']],
  SV: [['San Salvador', 'SAN SALVADOR']],
  NI: [['Managua', 'MANAGUA']],
  HN: [['Tegucigalpa', 'TEGUCIGALPA'], ['San Pedro Sula', 'SAN PEDRO SULA'], ['Roatán', 'ROATAN']],
  AR: [['Buenos Aires', 'BUENOS AIRES', 'CIUDAD AUTONOMA DE BUENOS AIRES', 'CIUDAD DE BUENOS AIRES', 'CABA', 'CAPITAL FEDERAL']],
  PE: [['Lima', 'LIMA', 'MIRAFLORES'], ['Cusco', 'CUSCO', 'CUZCO']],
  CL: [['Santiago', 'SANTIAGO']],
  BR: [['São Paulo', 'SAO PAULO'], ['Río de Janeiro', 'RIO DE JANEIRO']],
  DO: [['Punta Cana', 'PUNTA CANA'], ['Santo Domingo', 'SANTO DOMINGO']],
  CU: [['La Habana', 'LA HABANA', 'HAVANA']],
  CA: [['Toronto', 'TORONTO'], ['Vancouver', 'VANCOUVER'], ['Montreal', 'MONTREAL']],
  FR: [['París', 'PARIS']],
  GB: [['Londres', 'LONDON']],
  IT: [['Roma', 'ROMA', 'ROME'], ['Milán', 'MILANO', 'MILAN']],
  PT: [['Lisboa', 'LISBOA', 'LISBON']],
  NL: [['Ámsterdam', 'AMSTERDAM']],
  DE: [['Berlín', 'BERLIN'], ['Múnich', 'MUNCHEN', 'MUNICH']],
  JP: [['Tokio', 'TOKYO']],
}

/** Words that start many city names: alone, or cut after them, they name no city. */
const GENERIC_STUB = /^(?:CIUDAD|CD|CITY|SAN|SANTA|SANTO|SAO|NEW|LOS|LAS|LA|EL|PUERTO|PORT|FORT|SAINT|ST)$/

/** Gazetteer names that are also towns in Costa Rica: without a country they say nothing. */
const ALSO_AT_HOME = /^(?:SANTIAGO|GRANADA|TOLEDO|VALENCIA|MIRAFLORES|CARTAGENA|SANTA MARTA|SEVILLA)$/

/** A stub cut by the statement is at least this long; a shorter one has to be the whole name when no country is known. */
const CUT_LENGTH = 10

/**
 * The statement cuts the city: at the end when it is long (`CIUDAD DE MEX`),
 * and at the start when the name runs into the description column, which
 * keeps its first three letters (`RID _ESP` is Madrid, `DAD DE` is Ciudad
 * de…). With the country known, a stub matches a printed name it starts, with
 * or without those three letters. Without it, only a whole name or a stub
 * long enough to have been cut matches, so `SAN PEDRO` stays at home.
 */
function matchesStub(printed: string, stub: string, inCountry: boolean): boolean {
  const tail = printed.slice(3)
  if (inCountry) return printed.startsWith(stub) || tail.startsWith(stub)
  if (ALSO_AT_HOME.test(printed)) return false
  if (printed === stub || (tail === stub && stub.length >= 5)) return true
  return stub.length >= CUT_LENGTH && (printed.startsWith(stub) || tail.startsWith(stub))
}

/** The gazetteer city a stub stands for, in `country` or anywhere. */
function findCity(stub: string, country: string | null): { country: string; city: string } | null {
  // A generic word alone is the start of too many names to be one of them.
  if (stub.length < 3 || /\d/.test(stub) || GENERIC_STUB.test(stub)) return null
  // Several fit: the most visited, which the gazetteer lists first.
  for (const code of country ? [country] : Object.keys(GAZETTEER)) {
    for (const [city, ...printed] of GAZETTEER[code] ?? []) {
      if (printed.some((name) => matchesStub(name, stub, country !== null))) return { country: code, city }
    }
  }
  return null
}

/**
 * Country and city where the cardholder was, as far as the `Lugar` tells.
 * A trailing ISO code gives the country; the rest is a city stub looked up in
 * the gazetteer: in the country the `Lugar` names, else in `hint` (the
 * country the merchant is known to be in), else anywhere.
 */
export function guessPlace(place: string | null, hint: string | null = null): { country: string | null; city: string | null } {
  if (!place) return { country: null, city: null }
  // A letter the statement could not print arrives as `?`.
  const p = stripAccents(place).toUpperCase().replace(/[_,]/g, ' ').replace(/\?.*$/, '').replace(/\s+/g, ' ').trim()
  const code = / ([A-Z]{3})$/.exec(` ${p}`)?.[1]
  const printed = code && ISO3_TO_ISO2[code] ? ISO3_TO_ISO2[code] : null
  if (printed) return findCity(p.slice(0, -3).trim(), printed) ?? { country: printed, city: null }
  return (hint ? findCity(p, hint) : null) ?? findCity(p, null) ?? { country: null, city: null }
}

/** A city name from another source (the AI) as the gazetteer spells it; null for a generic stub such as `Ciudad`. */
export function canonicalCity(city: string | null, country: string | null): string | null {
  if (!city) return null
  const stub = stripAccents(city).toUpperCase().replace(/\s+/g, ' ').trim()
  return findCity(stub, country)?.city ?? (GENERIC_STUB.test(stub) ? null : city)
}

/**
 * A city another source (the AI) named, as the gazetteer spells it, only when
 * the gazetteer knows that exact name in `country`; null otherwise. Travel
 * lists no city it cannot vouch for.
 */
export function knownCity(city: string | null, country: string): string | null {
  if (!city) return null
  const name = stripAccents(city).toUpperCase().replace(/\s+/g, ' ').trim()
  for (const [spanish, ...printed] of GAZETTEER[country] ?? []) {
    if (printed.includes(name) || stripAccents(spanish).toUpperCase() === name) return spanish
  }
  return null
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
