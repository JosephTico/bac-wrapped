/**
 * The stills themselves: the five stories of the preview's reel as they look
 * settled, photographed in the sample year by `scripts/opening-stills.mjs`.
 * Imported, so the build names each file by its content and a new photograph
 * is never served from an old cache. Only the opening asks for them.
 */

import bigNight from './big-night.webp'
import cover from './cover.webp'
import type { StillStory } from './print'
import topMerchants from './top-merchants.webp'
import travel from './travel.webp'
import weekdays from './weekdays.webp'

export const STILLS: Record<StillStory, string> = {
  'top-merchants': topMerchants,
  'big-night': bigNight,
  cover,
  weekdays,
  travel,
}
