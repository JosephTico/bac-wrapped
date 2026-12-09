/**
 * Geometry of the months list, in frame units, shared by the story and its
 * poster so both place every bar, era and sticker the same way.
 */

/** The heading sits at y 13; the list runs y 20–82, which leaves a line for the touch label above the share bar's y 86. */
export const HEADING_TOP = 13
export const LIST_TOP = 20
export const LIST_HEIGHT = 62
/** A row never grows past this at rest, so a short year does not become three huge bars. */
export const MAX_REST = 8
/** An open row. */
export const OPEN = 22
/** Bars start at x 18 and stop at x 86, clear of the rail livery (x 88–99). */
export const LIST_END = 86
export const TRACK = LIST_END - 18
export const BAR_FLOOR = 8
/** Padding inside a bar, and the gap between a bar, its era and its sticker. */
export const BAR_PAD = 2
export const GAP = 2
export const BAR_RADIUS = 1.4
/** Above and below a bar inside its row, in cqb. */
export const ROW_PAD = 0.35
/** The era and the sticker are set at note size: `--story-text-note` in cqi, on `--leading-snug`. */
export const NOTE = 3.4
export const LEADING = 1.12
/**
 * A row's sticker is a pill 1em tall, not the kit's 1.6em: an era over a kit
 * sticker is taller than a bar of a twelve-month list.
 */
export const PIN_HEIGHT = 1
/** Between an era and the sticker under it, in cqb. */
export const STACK_GAP = 0.3
/** A row that holds a two-line era over its sticker: taller than that block (`blockHeight(2, true, …)`) and the row's padding. */
export const TALL = { cqi: 12.6, cqb: 1.2 }

/**
 * What the stylesheet takes from here, set on the list, so the story and the
 * poster place a row from the same numbers.
 */
export const ROW_VARS = {
  '--months-pad': `${ROW_PAD}cqb`,
  '--months-gap': `${GAP}cqi`,
  '--months-bar-pad': `${BAR_PAD}cqi`,
  '--months-floor': `${BAR_FLOOR}cqi`,
  '--months-radius': `${BAR_RADIUS}cqi`,
  '--months-stack': `${STACK_GAP}cqb`,
  '--months-pin': PIN_HEIGHT,
  '--months-tall': `calc(${TALL.cqi}cqi + ${TALL.cqb}cqb)`,
} as const

/**
 * Height of what a row sets inside or beside its bar: the era's lines, and
 * the sticker when it sits under them. `note` is the type size and `cqb` the
 * frame unit, both in px.
 */
export function blockHeight(lines: number, stack: boolean, note: number, cqb: number): number {
  return lines * LEADING * note + (stack ? STACK_GAP * cqb + PIN_HEIGHT * note : 0)
}

/**
 * Row block sizes at rest, in px, for a frame whose units measure `cqi` and
 * `cqb` px. `talls` rows are tall (the quietest month, and the peak when its
 * bar is not the longest on screen); the others share what is left.
 * `months.css` writes the same sums in CSS units.
 */
export function rowHeights(count: number, talls: number, cqi: number, cqb: number): { rest: number; tall: number } {
  const tall = TALL.cqi * cqi + TALL.cqb * cqb
  const rest = (LIST_HEIGHT * cqb - talls * tall) / Math.max(1, count - talls)
  return { rest: Math.min(rest, MAX_REST * cqb), tall }
}

export function barLength(share: number, track: number, floor: number): number {
  return Math.max(floor, share * track)
}

/** An era set on one line or on two, with the width it takes. */
interface EraFit {
  lines: readonly string[]
  width: number
}

export interface EraFits {
  one: EraFit
  /** Its two most even lines; null for a single word. */
  two: EraFit | null
}

/** Measures an era from the widths of its words and of a space. */
export function eraFits(words: readonly string[], widths: readonly number[], space: number): EraFits {
  const span = (from: number, to: number) => widths.slice(from, to).reduce((sum, width) => sum + width, (to - from - 1) * space)
  const one = { lines: [words.join(' ')], width: span(0, words.length) }
  let two: EraFit | null = null
  for (let cut = 1; cut < words.length; cut++) {
    const width = Math.max(span(0, cut), span(cut, words.length))
    if (!two || width < two.width) two = { lines: [words.slice(0, cut).join(' '), words.slice(cut).join(' ')], width }
  }
  return { one, two }
}

type Side = 'in' | 'out'

export interface Placement {
  /** Inside the bar, or after it. */
  era: Side
  /** The era as it is set: one line or two. */
  lines: readonly string[]
  /** Where the sticker goes; null on a row without one. */
  pin: Side | null
  /** The sticker sits under the era instead of beside it. */
  stack: boolean
  /** Two lines of era over a sticker: the row needs the tall height. */
  tall: boolean
  /** Nothing fits whole: the era is cut with an ellipsis. */
  cut: boolean
}

const OTHER = { in: 'out', out: 'in' } as const

/**
 * Where a row's era and sticker go. The era is kept whole: on one line where
 * that fits, else on two, and only cut when a single word is wider than
 * either side of the bar's end. Every length is in the same unit (px in the
 * story, poster px on the poster); `sticker` is null on a row without one.
 */
export function place(row: { bar: number; era: EraFits; sticker: number | null; track: number; pad: number; gap: number }): Placement {
  const { bar, era, sticker, track, pad, gap } = row
  const room = { in: bar - 2 * pad, out: track - bar - gap }
  const wider: Side = room.in >= room.out ? 'in' : 'out'
  const at = (side: Side, fit: EraFit, pin: Side | null, more: Partial<Placement> = {}): Placement => ({ era: side, lines: fit.lines, pin, stack: false, tall: false, cut: false, ...more })

  if (sticker === null) {
    if (era.one.width <= room.in) return at('in', era.one, null)
    if (era.one.width <= room.out) return at('out', era.one, null)
    if (era.two && era.two.width <= room[wider]) return at(wider, era.two, null)
    return at(wider, era.two ?? era.one, null, { cut: true })
  }

  for (const fit of era.two ? [era.one, era.two] : [era.one]) {
    // Side by side; then one on each side of the bar's end; then the sticker under a one-line era.
    for (const side of ['in', 'out'] as const) if (fit.width + gap + sticker <= room[side]) return at(side, fit, side)
    for (const side of ['in', 'out'] as const) if (fit.width <= room[side] && sticker <= room[OTHER[side]]) return at(side, fit, OTHER[side])
    if (fit === era.one) for (const side of ['out', 'in'] as const) if (fit.width <= room[side] && sticker <= room[side]) return at(side, fit, side, { stack: true })
  }
  if (era.two && era.two.width <= room[wider] && sticker <= room[wider]) return at(wider, era.two, wider, { stack: true, tall: true })
  // A long bar with a long word and no room after it: both stay on the wider side and the era gives way.
  return at(wider, era.one, wider, { cut: true })
}
