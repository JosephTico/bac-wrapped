/** Width of `text` at `size` px. */
export type MeasureFooter = (text: string, size: number) => number

export interface FooterOptions {
  host: string
  /** Inline room between the gutters, px. */
  width: number
  /** Preferred size, px. */
  size: number
}

/**
 * The size, in px, the poster's footer sets the host at. The footer says
 * where the image comes from and nothing else: the name is the signature's,
 * at the top. The host is never cut: when it is wider than the band at the
 * preferred size it is set at the largest size at which all of it fits.
 */
export function fitFooter(measure: MeasureFooter, { host, width, size }: FooterOptions): number {
  for (let at = size; at > 1; at -= 1) {
    if (measure(host, at) <= width) return at
  }
  return 1
}
