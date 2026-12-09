/** Written by `node scripts/opening-stills.mjs` with the stills. Not edited by hand. */

/** The sample year the stills were taken of (`stillsFingerprint` in `print.ts`). */
export const STILLS_FINGERPRINT = '1521a783d5240e'

/** The palette each story was photographed in: its board's colour until its still is in. */
export const STILL_THEMES = {
  'top-merchants': 'jade',
  'big-night': 'night',
  'cover': 'fluor',
  'weekdays': 'jade',
  'travel': 'cobalt'
} as const
