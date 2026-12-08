/**
 * Geometry of the months list, in frame units, shared by the story and its
 * poster so both place every bar, era and sticker the same way.
 */

/** The heading sits at y 13; the list runs y 20–84. */
export const HEADING_TOP = 13
export const LIST_TOP = 20
export const LIST_HEIGHT = 64
/** A row never grows past this at rest, so a short year does not become three huge bars. */
const MAX_REST = 8
/** An open row. */
export const OPEN = 22
/** Bars start at x 18 and stop at x 86, clear of the rail livery (x 88–99). */
export const LIST_END = 86
export const TRACK = LIST_END - 18
export const BAR_FLOOR = 8
/** Padding inside a bar, and the gap between a bar, its era and its sticker. */
export const BAR_PAD = 2
export const GAP = 2

/** Row block sizes in cqb: at rest, and squeezed while another row is open. */
export function sizes(count: number): { rest: number; squeezed: number } {
  const rest = Math.min(LIST_HEIGHT / Math.max(1, count), MAX_REST)
  return { rest, squeezed: count > 1 ? Math.min(rest, (LIST_HEIGHT - OPEN) / (count - 1)) : rest }
}

export function barLength(share: number, track: number, floor: number): number {
  return Math.max(floor, share * track)
}

export interface Placement {
  /** Inside the bar, or just after it. */
  era: 'in' | 'out'
  /** Inside the bar's end, after the bar and era, or stacked under an outside era. */
  sticker: 'in' | 'out' | 'stack' | null
}

/**
 * Where a row's era and sticker go. Every length is in the same unit (px in
 * the story, poster px on the poster); `sticker` is null on a row without one.
 */
export function place(row: { bar: number; era: number; sticker: number | null; track: number; pad: number; gap: number }): Placement {
  const { bar, era, sticker, track, pad, gap } = row
  const eraFits = era + 2 * pad <= bar
  if (sticker === null) return { era: eraFits ? 'in' : 'out', sticker: null }
  if (era + gap + sticker + 2 * pad <= bar) return { era: 'in', sticker: 'in' }
  const after = track - bar - gap
  if (eraFits && sticker <= after) return { era: 'in', sticker: 'out' }
  if (era + gap + sticker <= after) return { era: 'out', sticker: 'out' }
  if (sticker <= after) return { era: 'out', sticker: 'stack' }
  // A long bar with no room after it: both stay inside and the era gives way.
  return { era: 'in', sticker: 'in' }
}
