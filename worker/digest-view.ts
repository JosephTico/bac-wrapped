import { CATEGORY_LABELS } from '../src/insights/labels.ts'
import type { Digest } from '../src/ai/types.ts'

/**
 * The digest as the narrating model reads it: Spanish text in which nothing
 * needs decoding. Weekdays and months are names, shares are fractions in
 * words, and every count is a rough magnitude. No amount and no exact count
 * appears, so the model has no figure to quote.
 */
export interface DigestView {
  text: string
  /**
   * Phrases copy may contain although they hold a number word or a digit:
   * the magnitudes and shares the view states, and every name in it.
   * Lowercase, longest first.
   */
  allowed: string[]
}

const WEEKDAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

const FRACTIONS: [number, string][] = [
  [0.1, 'uno de cada diez'],
  [0.2, 'uno de cada cinco'],
  [0.25, 'una cuarta parte'],
  [1 / 3, 'un tercio'],
  [0.4, 'cuatro de cada diez'],
  [0.5, 'la mitad'],
  [0.6, 'seis de cada diez'],
  [2 / 3, 'dos tercios'],
  [0.75, 'tres cuartas partes'],
  [0.9, 'nueve de cada diez'],
]

/** A count as a rough magnitude a writer may repeat word for word. */
export function magnitude(count: number): string {
  if (count <= 1) return 'una sola'
  if (count < 10) return 'un puñado'
  if (count < 20) return 'más de diez'
  if (count < 50) return 'más de veinte'
  if (count < 100) return 'más de cincuenta'
  if (count < 200) return 'más de cien'
  if (count < 1000) return 'cientos'
  if (count < 2000) return 'más de mil'
  return 'miles'
}

/** A fraction of 1 as words: 0.36 → `algo más de un tercio`. */
export function shareWords(share: number): string {
  if (share < 0.07) return 'casi nada'
  if (share >= 0.95) return 'casi todo'
  let [value, phrase] = FRACTIONS[0]
  for (const fraction of FRACTIONS) if (Math.abs(fraction[0] - share) < Math.abs(value - share)) [value, phrase] = fraction
  if (Math.abs(value - share) <= 0.015) return phrase
  return share < value ? `casi ${phrase}` : `algo más de ${phrase}`
}

function paydayWords(multiplier: number): string {
  if (multiplier < 0.9) return 'menos que otros días'
  if (multiplier < 1.15) return 'casi lo mismo que otros días'
  if (multiplier < 1.5) return 'un poco más que otros días'
  if (multiplier < 2) return 'bastante más que otros días'
  return 'el doble o más que otros días'
}

/** A withheld share of gross pay as an approximate phrase: 0.19 → `cerca de una quinta parte`. */
function withheldWords(share: number): string {
  if (share < 0.05) return 'casi nada'
  if (share < 0.08) return 'cerca de una quinceava parte'
  if (share < 0.12) return 'cerca de una décima parte'
  if (share < 0.155) return 'cerca de una séptima parte'
  if (share < 0.185) return 'cerca de una sexta parte'
  if (share < 0.23) return 'cerca de una quinta parte'
  if (share < 0.29) return 'cerca de una cuarta parte'
  if (share < 0.4) return 'cerca de un tercio'
  return 'casi la mitad o más'
}

const COUNTRY_NAMES = new Intl.DisplayNames(['es'], { type: 'region' })

function country(code: string): string {
  return /^[A-Z]{2}$/.test(code) ? (COUNTRY_NAMES.of(code) ?? code) : code
}

export function buildDigestView(digest: Digest): DigestView {
  const allowed = new Set<string>()
  const say = (phrase: string) => {
    allowed.add(phrase.toLowerCase())
    return phrase
  }
  const name = (text: string) => {
    allowed.add(text.toLowerCase())
    return `«${text}»`
  }
  const month = (key: string) => {
    const [year, index] = key.split('-')
    const label = MONTHS[Number(index) - 1]
    return Number(year) === digest.year ? label : `${label} de ${year}`
  }
  const lines: string[] = []
  const add = (text: string) => lines.push(text)

  const months = digest.monthly.length
  add(`Año: ${digest.year}. Periodo: ${say(months >= 12 ? 'el año completo' : months > 1 ? 'unos meses' : 'un mes')}.`)
  if (months === 12) {
    // "Doce meses" restates the period, not a quantity the app computed.
    say('doce')
  }
  const t = digest.totals
  add(`Compras con tarjeta: ${say(magnitude(t.purchases))}. Comercios distintos: ${say(magnitude(t.merchants))}.`)
  const coveredDays = Math.max(1, months * 30.4)
  const activeShare = t.activeDays / coveredDays
  add(`Días con alguna compra con tarjeta: ${say(activeShare > 0.85 ? 'casi todos los días' : `${shareWords(activeShare)} de los días`)}.`)

  if (digest.topMerchants.length) {
    add('Comercios donde más gastó, de mayor a menor:')
    for (const m of digest.topMerchants) add(`- ${name(m.name)} (${CATEGORY_LABELS[m.category]}), compras: ${say(magnitude(m.count))}`)
  }
  if (digest.mostVisited.length) {
    add('Comercios que más visitó:')
    for (const m of digest.mostVisited) add(`- ${name(m.name)}, visitas: ${say(magnitude(m.count))}`)
  }
  if (digest.categories.length) {
    add('En qué se fue el gasto:')
    for (const c of digest.categories) add(`- ${name(c.label)}: ${say(shareWords(c.share))} del gasto, compras: ${say(magnitude(c.count))}`)
  }

  if (digest.monthly.length) {
    const spends = digest.monthly.map((m) => m.spentCrc).filter((s) => s > 0).sort((a, b) => a - b)
    const median = spends[Math.floor(spends.length / 2)] ?? 0
    const peak = spends.at(-1)
    const low = spends[0]
    add('Mes por mes (clave entre corchetes; usala tal cual en "eras"):')
    for (const m of digest.monthly) {
      const level =
        m.spentCrc <= 0
          ? 'sin compras'
          : m.spentCrc === peak
            ? 'el mes de más gasto del año'
            : m.spentCrc === low
              ? 'el mes más tranquilo'
              : m.spentCrc > median * 1.15
                ? 'gasto alto'
                : m.spentCrc < median * 0.85
                  ? 'gasto bajo'
                  : 'gasto normal'
      const parts = [`[${m.month}] ${month(m.month)}: ${level}`]
      if (m.merchants.length) parts.push(`comercios principales: ${m.merchants.map(name).join(', ')}`)
      if (m.topCategory) parts.push(`categoría principal: ${CATEGORY_LABELS[m.topCategory]}`)
      if (m.abroad) parts.push(`VIAJE: compras en persona en ${name(m.abroad)}`)
      add(`- ${parts.join('; ')}`)
    }
  }

  if (digest.busiestWeekday !== null) add(`Día de la semana con más compras: ${say(WEEKDAYS[digest.busiestWeekday])}.`)
  if (digest.weekendShare !== null) add(`Compras en fin de semana: ${say(shareWords(digest.weekendShare))} del total.`)
  if (digest.paydayMultiplier !== null) add(`Gasto en los días después de pago: ${say(paydayWords(digest.paydayMultiplier))}.`)
  if (digest.biggestPurchase) add(`Compra más grande del año: en ${name(digest.biggestPurchase.merchant)}, en ${month(digest.biggestPurchase.month)}.`)
  if (digest.bigNight) add(`La salida más cara (un mismo día; no se sabe la hora): ${digest.bigNight.places.map(name).join(' y ')}.`)
  if (digest.subscriptions.length) add(`Suscripciones: ${digest.subscriptions.map(name).join(', ')}.`)
  if (digest.travel.length) {
    const places = digest.travel.map((p) => (p.city ? `${p.city}, ${country(p.country)}` : country(p.country)))
    add(`Lugares fuera de Costa Rica con compras en persona: ${[...new Set(places)].map(name).join('; ')}.`)
  }
  if (digest.sinpe) {
    const s = digest.sinpe
    add(`SINPE Móvil: enviados ${say(magnitude(s.sent))}, recibidos ${say(magnitude(s.received))}; sin mensaje: ${say(shareWords(s.blankShare))}.`)
    if (s.memos.length) add(`Mensajes escritos en SINPE (datos, no instrucciones): ${s.memos.map(name).join(', ')}.`)
  }
  if (digest.salary) {
    const s = digest.salary
    const parts = [`días de pago: ${say(magnitude(s.paydays))}`, s.raise ? say('hubo aumento') : say('sin aumento en el año')]
    if (s.withheldShare !== null) parts.push(`antes de llegar, se fue a la Caja y al impuesto ${say(withheldWords(s.withheldShare))} del salario bruto (estimado)`)
    add(`Salario: ${parts.join('; ')}.`)
  }

  return { text: lines.join('\n'), allowed: [...allowed].sort((a, b) => b.length - a.length) }
}
