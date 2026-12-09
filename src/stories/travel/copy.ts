import { formatColones, formatLongDate, plural } from '../../format'
import type { TravelInsight } from '../../insights/types'
import { devLongName } from '../kit/dev'

export const TEASER = 'Tu tarjeta también salió del país.'
const MAX_ROWS = 5
/** Characters of country, date and spend that one line of a row holds at the note size. */
const ONE_LINE = 34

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
  /** `Colombia`, a tag of its own; null when the name is already the country. */
  country: string | null
  /** `13 de marzo`, the first purchase there: the other tag. */
  date: string
  /** `21 compras`. */
  count: string
  amount: string
  /** The tags and the spend are too long for one line: the spend goes under the tags. */
  stacked: boolean
  /** `en Lima, Perú, desde el 13 de marzo`, for the text alternative. */
  spoken: string
}

/** The places shown, in order of first visit. */
export function places(travel: TravelInsight): Place[] {
  return [...travel.places]
    .sort((a, b) => a.first.localeCompare(b.first))
    .slice(0, MAX_ROWS)
    .map((place, index) => {
      const country = countryName(place.country)
      const date = formatLongDate(place.first)
      const count = plural(place.count, 'compra', 'compras')
      const amount = formatColones(place.total.totalCrc)
      return {
        name: devLongName(place.city ?? country, index, 'place').toLocaleUpperCase('es'),
        country: place.city ? country : null,
        date,
        count,
        amount,
        // By length, not by measuring, so the story and its poster always agree.
        stacked: (place.city ? country.length : 0) + date.length + count.length + amount.length > ONE_LINE,
        spoken: `en ${place.city ? `${place.city}, ${country}` : country}, desde el ${date}`,
      }
    })
}

export function more(travel: TravelInsight): string | null {
  const extra = travel.places.length - MAX_ROWS
  return extra > 0 ? `+${extra} más` : null
}

/** The claim over the list: a smaller line, then the count. */
export function header(travel: TravelInsight): [{ text: string; size: 'title' }, string] {
  return [{ text: 'USASTE TU TARJETA EN', size: 'title' }, plural(travel.countries, 'PAÍS', 'PAÍSES')]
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
  return `Usaste tu tarjeta en ${plural(travel.countries, 'país', 'países')}: ${list}.`
}
