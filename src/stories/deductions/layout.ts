/**
 * Geometry of the deductions story, shared with its poster. The boards take
 * the upper part and a stack of five blocks the lower: the figure, its words,
 * the estimate, the line and the closing board. The stack stands on `bottom`
 * and is as tall as its lines make it; the boards take what it leaves, so no
 * two blocks can meet whatever the frame's proportions.
 */

/** The composition, in % of the frame: x and `to` of its width, `top` and `bottom` of its height. `bottom` is 2 above the share bar's plate. */
export const AREA = { x: 6, to: 94, top: 12.5, bottom: 86 } as const
/** The slip takes the start of the boards block, the two cut boards its end column. In % of the frame's width. */
export const SLIP = { x: 6, to: 58 } as const
export const CUT_COLUMN = { x: 62, to: 94 } as const
/** The boards block is never taller than this, in % of the frame's height: with room to spare the free ground stays above it. */
export const BOARDS_MAX = 38
/** Where the two cut boards rest, as shares of the boards block's height. The slip takes all of it. */
export const CUTS = [
  { y: 0, h: 18 / 38 },
  { y: 20 / 38, h: 18 / 38 },
] as const
/**
 * The space above each block of the stack, in cqi. The words hang from the
 * figure and the estimate belongs to them (small); the line is a statement
 * of its own (large); the board closes (medium, the story gap).
 */
export const GAPS = { figure: 5, words: 1, estimate: 2, line: 4.5, closing: 3 } as const
/** Above and below the closing board's text, in cqi. */
export const CLOSING_PAD = 1.5

/** What the stylesheet takes from here, set on the flow. */
export const FLOW_VARS = {
  '--ded-boards-max': `${BOARDS_MAX}cqb`,
  '--ded-slip': `${SLIP.to - SLIP.x}cqi`,
  '--ded-cut': `${CUT_COLUMN.to - CUT_COLUMN.x}cqi`,
  '--ded-gap-figure': `${GAPS.figure}cqi`,
  '--ded-gap-words': `${GAPS.words}cqi`,
  '--ded-gap-estimate': `${GAPS.estimate}cqi`,
  '--ded-gap-line': `${GAPS.line}cqi`,
  '--ded-gap-closing': `${GAPS.closing}cqi`,
  '--ded-closing-pad': `${CLOSING_PAD}cqi`,
} as const

const STACK = ['figure', 'words', 'estimate', 'line', 'closing'] as const
export type StackBlock = (typeof STACK)[number]

/**
 * Where everything sits, in px, for a frame whose units measure `cqi` and
 * `cqb` px, from the height each block of the stack takes. The stylesheet
 * lays the story out the same way with a grid; the poster calls this.
 */
export function stackLayout(heights: Record<StackBlock, number>, cqi: number, cqb: number): Record<StackBlock, number> & { boards: { y: number; height: number } } {
  const tops = {} as Record<StackBlock, number>
  let y = AREA.bottom * cqb
  for (const block of STACK.toReversed()) {
    y -= heights[block]
    tops[block] = y
    y -= GAPS[block] * cqi
  }
  const height = Math.max(0, Math.min(y - AREA.top * cqb, BOARDS_MAX * cqb))
  return { ...tops, boards: { y: y - height, height } }
}
