import { formatLongDate } from '../../format'

/** `14 de marzo – 2 de diciembre`: the date range a tag prints under a figure. */
export function dateRange(from: string, to: string): string {
  return `${formatLongDate(from)} – ${formatLongDate(to)}`
}
