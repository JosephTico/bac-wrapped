/** Width of `text` at `size` px. */
export type MeasureFooter = (text: string, size: number, side: 'credit' | 'host') => number

export interface FooterFit {
  /** `BAC Wrapped 2026 · no oficial`, or without the year when it had to go. */
  credit: string
  host: string
  /** Font size in px for both sides. */
  size: number
  /** True when the two do not fit one line even at the floor: the host goes on a line of its own. */
  stacked: boolean
}

export interface FooterOptions {
  year: number
  host: string
  /** Inline room between the gutters, px. */
  width: number
  /** Least clear space between the credit and the host on one line, px. */
  gap: number
  /** Preferred size, px. */
  size: number
  /** Smallest size allowed, px. */
  floor: number
}

/**
 * Fits the poster's credit and host into the footer band so they never
 * overlap, whatever the host's length. In order: shrink both down to the
 * floor; drop the year from the credit and try again from the full size;
 * then stack the host under the credit at the largest size both lines fit.
 * "no oficial" is never dropped.
 */
export function fitFooter(measure: MeasureFooter, options: FooterOptions): FooterFit {
  const { year, host, width, gap, size, floor } = options
  const full = `BAC Wrapped ${year} · no oficial`
  const short = 'BAC Wrapped · no oficial'
  const fits = (credit: string, at: number) => measure(credit, at, 'credit') + gap + measure(host, at, 'host') <= width
  for (const credit of [full, short]) {
    for (let at = size; at >= floor; at -= 1) {
      if (fits(credit, at)) return { credit, host, size: at, stacked: false }
    }
  }
  for (let at = size; at > floor; at -= 1) {
    if (Math.max(measure(short, at, 'credit'), measure(host, at, 'host')) <= width) return { credit: short, host, size: at, stacked: true }
  }
  return { credit: short, host, size: floor, stacked: true }
}
