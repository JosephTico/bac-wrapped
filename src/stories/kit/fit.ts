/**
 * Fitting maths for the fitted block. Pure: the DOM (`FittedBlock`) and the
 * canvas (`Poster.fitted`) both measure a line at a few `font-stretch` stops
 * and ask here which stretch makes it span the block.
 */

export const STRETCH_MIN = 50
export const STRETCH_MAX = 150

/** Widths of one string, one per stretch stop, narrowest first. */
export type Widths = readonly number[]

export type Fit =
  /** Spans the block exactly. */
  | 'fitted'
  /** Too short even at the widest stretch: stays there, aligned to the start. */
  | 'short'
  /** One word wider than the block at 50%: scaled down as a last resort. */
  | 'over'

export interface MeasuredLine {
  text: string
  /** Width of the whole line at each stop. */
  widths: Widths
  /** Each word at each stop, and a space, for wrapping. */
  words: { text: string; widths: Widths }[]
  space: Widths
  /** A sentence: break it into as many lines as read well, not only when it overflows. */
  free?: boolean
  /** Widest stretch this line may take. Default 150. */
  max?: number
  /** Narrowest stretch this line may take: below it the line wraps, and a single word is `over`. Default the first stop. */
  min?: number
}

/**
 * The narrowest a name may be set on Anybody's width axis at the small
 * sizes (`body`, `note`): 75, the kit's `--wdth-narrow`. Below it small
 * capitals close up and a name is no longer read at a glance on a phone.
 */
export const NAME_FLOOR = 75

/** Larger type stays legible narrower: what a hero name may be condensed to, by size. */
const NAME_FLOORS: Record<string, number> = { mega: 62, figure: 62, headline: 62, title: 64, lead: 68 }

/**
 * The narrowest a name may be set at `size`. A name that would need less is
 * set a size smaller, on more lines, or runs as a marquee. The floor rises
 * as the type gets smaller: 62 at `headline` and above, 64 at `title`, 68 at
 * `lead`, 75 below.
 */
export function nameFloor(size: string): number {
  return NAME_FLOORS[size] ?? NAME_FLOOR
}

/** Width of a line at `stretch`, interpolated between the measured stops. */
export function widthAt(widths: Widths, stops: readonly number[], stretch: number): number {
  if (stretch <= stops[0]) return widths[0]
  for (let i = 1; i < stops.length; i++) {
    if (stretch <= stops[i]) return widths[i - 1] + ((stretch - stops[i - 1]) / (stops[i] - stops[i - 1])) * (widths[i] - widths[i - 1])
  }
  return widths[widths.length - 1]
}

export interface FittedLine {
  text: string
  /** `font-stretch` in percent, 50–150. */
  stretch: number
  fit: Fit
  /** Font-size multiplier; below 1 only when `fit` is `over`. */
  scale: number
  /** Index of the source line this one came from. */
  source: number
}

/** Sub-pixel slack so a line that already fits is not called short or over. */
const SLACK = 0.5

/**
 * The stretch at which a line measures `target`, by linear interpolation
 * between the measured stops (advance widths interpolate linearly along a
 * variable font axis between masters).
 */
export function stretchFor(widths: Widths, target: number, stops: readonly number[], max = STRETCH_MAX, min = stops[0]): Pick<FittedLine, 'stretch' | 'fit' | 'scale'> {
  const floor = Math.max(min, stops[0])
  const first = widthAt(widths, stops, floor)
  if (target <= first) {
    const over = first > target + SLACK
    return { stretch: floor, fit: over ? 'over' : 'fitted', scale: over ? target / first : 1 }
  }
  for (let i = 1; i < stops.length; i++) {
    if (stops[i - 1] >= max) break
    if (target <= widths[i]) {
      const span = widths[i] - widths[i - 1]
      const stretch = span > 0 ? stops[i - 1] + ((target - widths[i - 1]) / span) * (stops[i] - stops[i - 1]) : stops[i]
      return stretch > max ? { stretch: max, fit: 'short', scale: 1 } : { stretch, fit: 'fitted', scale: 1 }
    }
  }
  const widest = Math.min(max, stops[stops.length - 1])
  const reached = widths[stops.indexOf(widest)] ?? widths[widths.length - 1]
  return { stretch: widest, fit: target - reached > SLACK ? 'short' : 'fitted', scale: 1 }
}

/**
 * Splits `sizes` (word widths) into `count` consecutive groups so the widest
 * group is as narrow as possible. Returns the start index of each group.
 */
export function balance(sizes: readonly number[], space: number, count: number): number[] {
  const n = sizes.length
  const width = (from: number, to: number) => {
    let sum = (to - from - 1) * space
    for (let i = from; i < to; i++) sum += sizes[i]
    return sum
  }
  // best[k][i]: narrowest possible widest line when words i… are split into k lines.
  const best: number[][] = [[]]
  const cut: number[][] = [[]]
  for (let k = 1; k <= count; k++) {
    best[k] = []
    cut[k] = []
    for (let i = n - k; i >= 0; i--) {
      if (k === 1) {
        best[k][i] = width(i, n)
        cut[k][i] = n
        continue
      }
      best[k][i] = Infinity
      for (let j = i + 1; j <= n - (k - 1); j++) {
        const widest = Math.max(width(i, j), best[k - 1][j])
        if (widest < best[k][i]) {
          best[k][i] = widest
          cut[k][i] = j
        }
      }
    }
  }
  const starts: number[] = []
  for (let k = count, i = 0; k >= 1; k--) {
    starts.push(i)
    i = cut[k][i]
  }
  return starts
}

/**
 * Fits every line to `target`. A line that does not fit at the narrowest
 * stretch wraps into more fitted lines; a `free` line (a sentence) is first
 * split into the number of lines that puts each near its natural width.
 */
export function fitBlock(lines: readonly MeasuredLine[], target: number, stops: readonly number[]): FittedLine[] {
  const natural = Math.max(0, stops.indexOf(100))
  const out: FittedLine[] = []
  lines.forEach((line, source) => {
    const words = line.words
    const min = line.min ?? stops[0]
    const narrow = words.map((word) => widthAt(word.widths, stops, min))
    const space = widthAt(line.space, stops, min)
    const fitsIn = (count: number) => {
      const starts = balance(narrow, space, count)
      return starts.every((start, i) => {
        const end = starts[i + 1] ?? words.length
        let sum = (end - start - 1) * space
        for (let w = start; w < end; w++) sum += narrow[w]
        return sum <= target + SLACK
      })
    }
    // A sentence leans wide: it takes another line once it would sit below about 80% stretch.
    let count = line.free && target > 0 ? Math.max(1, Math.ceil(line.widths[natural] / target - 0.25)) : 1
    count = Math.min(count, Math.max(1, words.length))
    if (count === 1 && widthAt(line.widths, stops, min) <= target + SLACK) {
      out.push({ text: line.text, source, ...stretchFor(line.widths, target, stops, line.max, min) })
      return
    }
    while (count < words.length && !fitsIn(count)) count++
    const starts = balance(
      words.map((word) => word.widths[natural]),
      line.space[natural],
      count,
    )
    starts.forEach((start, i) => {
      const group = words.slice(start, starts[i + 1] ?? words.length)
      const widths = stops.map((_, s) => group.reduce((sum, word) => sum + word.widths[s], (group.length - 1) * line.space[s]))
      out.push({ text: group.map((word) => word.text).join(' '), source, ...stretchFor(widths, target, stops, line.max, min) })
    })
  })
  return out
}
