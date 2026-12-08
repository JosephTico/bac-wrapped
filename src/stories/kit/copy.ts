import { formatLongDate } from '../../format'
import type { WrappedData } from '../../insights/types'
import type { StoryId } from '../ids'

/** The teaser line of a story: the AI's when there is one, else the built-in. */
export function teaserText(data: WrappedData, id: StoryId, builtIn: string): string {
  return data.narrative?.teasers[id] ?? builtIn
}

/** `14 de marzo – 2 de diciembre`: the date range a tag prints under a figure. */
export function dateRange(from: string, to: string): string {
  return `${formatLongDate(from)} – ${formatLongDate(to)}`
}
