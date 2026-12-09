/**
 * The summary ticket's geometry, shared by the story and its poster so the
 * image is the story's settled frame: same box, same tilt, same gaps.
 * Lengths are in cqi (1% of the frame's inline size) unless they say otherwise.
 */
export const TICKET = {
  /**
   * On the storyboard grid, in % of the frame. The rail's first band starts
   * at x 88.7: at its tilt the ticket's lowest end corner reaches x 86.9,
   * which leaves the kit's 1.5cqi of ground between board and band.
   */
  x: 6,
  to: 85,
  y: 13,
  h: 67,
  /** Top edge on the poster, in % of its height: the same ticket, centred where the chrome and the buttons were. */
  posterY: 16.5,
  /** Degrees it rests at once the story settles. */
  tilt: -1.5,
  /** Where the two rows of perforations start, as shares of its height. */
  perforations: [0.2, 0.88],
  /** Diameter of a perforation hole; the row is this tall. */
  hole: 1.4,
  pad: 4,
  columnGap: 4,
  /** The title's type size: the largest at which `RESUMEN {year}` is one fitted line across the ticket, near 56% of its width axis. */
  route: 15,
  /** A column heading: its type size, and the block it takes before the first entry. */
  heading: 3,
  headingBlock: 6.4,
  /** From one entry of a column to the next: the note size at a line height of 1.5. */
  entryStep: 5.1,
  /** A stat is its figure's capitals, this gap, then its unit. */
  statUnitGap: 1,
  /** From the top of one row of stats to the bottom of its units, and the gap to the next row. */
  statRow: 10.5,
  statGap: 3.9,
} as const
