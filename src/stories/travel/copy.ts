import { formatColones, formatCount, formatLongDate } from '../../format'
import type { TravelInsight } from '../../insights/types'

export const TEASER = 'Tu tarjeta también salió del país.'
const MAX_ROWS = 5
/** Characters of tag plus spend that one line of a row holds at the note size. */
const ONE_LINE = 36

const regions = new Intl.DisplayNames(['es'], { type: 'region' })

/** `CO` → `Colombia`. A code `Intl` does not know is shown as it came. */
function countryName(code: string): string {
  try {
    return regions.of(code.toUpperCase()) ?? code
  } catch {
    return code
  }
}

export interface Place {
  /** The city, or the country when the city is unknown, in capitals. */
  name: string
  /** `Colombia · 13 de marzo`; only the date when the name is already the country. */
  tag: string
  count: string
  amount: string
  /** The tag and the spend are too long for one line: the spend goes under the tag. */
  stacked: boolean
  /** `Lima, Perú (13 de marzo)`, for the text alternative. */
  spoken: string
}

/** The places shown, in order of first visit. */
export function places(travel: TravelInsight): Place[] {
  return [...travel.places]
    .sort((a, b) => a.first.localeCompare(b.first))
    .slice(0, MAX_ROWS)
    .map((place) => {
      const country = countryName(place.country)
      const date = formatLongDate(place.first)
      const tag = place.city ? `${country} · ${date}` : date
      const count = place.count === 1 ? '1 compra · ' : `${formatCount(place.count)} compras · `
      const amount = formatColones(place.total.totalCrc)
      return {
        name: (place.city ?? country).toLocaleUpperCase('es'),
        tag,
        count,
        amount,
        // By length, not by measuring, so the story and its poster always agree.
        stacked: tag.length + count.length + amount.length > ONE_LINE,
        spoken: `${place.city ? `${place.city}, ${country}` : country} (${date})`,
      }
    })
}

export function more(travel: TravelInsight): string | null {
  const extra = travel.places.length - MAX_ROWS
  return extra > 0 ? `+${formatCount(extra)} más` : null
}

function countries(travel: TravelInsight): string {
  return travel.countries === 1 ? '1 país' : `${formatCount(travel.countries)} países`
}

/** The claim over the list: a smaller line, then the count. */
export function header(travel: TravelInsight): [{ text: string; size: 'title' }, string] {
  return [{ text: 'TU TARJETA VIAJÓ A', size: 'title' }, countries(travel).toLocaleUpperCase('es')]
}

/**
 * Where things sit, in cqb: the header at y 13, rows from about y 25 down to
 * y 70 at most, above the sweep livery. Three rows or fewer are set larger.
 */
export function layout(count: number): { header: number; top: number; row: number; size: 'headline' | 'title' } {
  return count <= 3 ? { header: 13, top: 27, row: 14, size: 'headline' } : { header: 13, top: 24.5, row: 46 / count, size: 'title' }
}

export function describe(travel: TravelInsight): string {
  const list = places(travel)
    .map((place) => place.spoken)
    .join('; ')
  return `Tu tarjeta viajó a ${countries(travel)}: ${list}.`
}
