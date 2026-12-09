/**
 * The opening's hand is five photographs of the sample year's stories (the
 * `.webp` files here), taken by `scripts/opening-stills.mjs`. This is what
 * tells a photograph from the year it was taken of: a fingerprint of the
 * part of the sample those five stories read. The script stores it in
 * `fingerprint.ts`; `stills.test.ts` compares.
 */

import type { WrappedData } from '../../../insights/types'
import type { StoryId } from '../../../stories/ids'

/** The hand, from the start edge to the end edge. The cover is in the middle: it is the one that becomes the preview. */
export const STILL_STORIES = ['top-merchants', 'big-night', 'cover', 'weekdays', 'travel'] as const satisfies readonly StoryId[]

export type StillStory = (typeof STILL_STORIES)[number]

/** What the five stories draw from. A story that starts reading another part of the year belongs here too. */
function drawnFrom(data: WrappedData): unknown {
  return {
    year: data.year,
    firstName: data.firstName,
    coverage: data.coverage,
    purchases: data.totals.purchases,
    merchants: data.merchants,
    bigNight: data.bigNight,
    weekdays: data.weekdays,
    travel: data.travel,
  }
}

/** The same text whatever order the keys were written in. */
function stable(value: unknown): string {
  if (value instanceof Date) return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).filter(([, entry]) => entry !== undefined)
    entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stable(entry)}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/** A short fingerprint (cyrb53) of the part of a year the stills show. */
export function stillsFingerprint(data: WrappedData): string {
  const text = stable(drawnFrom(data))
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index)
    a = Math.imul(a ^ code, 2654435761)
    b = Math.imul(b ^ code, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16).padStart(14, '0')
}
