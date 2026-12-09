/**
 * The window an expansion may use, in % of the frame's height: it starts
 * under the top band (route line, wordmark, arrows, close) and ends above the
 * share bar's plate. Nothing an expansion scrolls is drawn outside it.
 */
export const EXPAND_WINDOW = { top: 12, bottom: 86 } as const

/** A turn of the wheel past this many pixels opens or folds; less than that is a nudge and snaps back. */
export const WHEEL_NUDGE = 40

/**
 * How many the opener of an expanding story announces: everything there is,
 * up to `cap`. Null when the story already shows all of them, so there is
 * nothing to open and no opener.
 */
export function expandCount(total: number, shown: number, cap = 100): number | null {
  return total > shown ? Math.min(total, cap) : null
}

/** Where an expanding story rested when a wheel gesture began: on the story, at the top of its sheet, or further into the sheet. */
export type WheelFrom = 'story' | 'top' | 'inside'

/**
 * What a wheel gesture asks of an expanding story once it has ended. It is
 * judged by where the scroller rested when the gesture began, not by its
 * offset: the browser has already scrolled by the time the page hears the
 * wheel. Inside the sheet the wheel only scrolls.
 */
export function wheelIntent(sum: number, from: WheelFrom): 'sheet' | 'story' | null {
  if (Math.abs(sum) < WHEEL_NUDGE) return null
  if (from === 'story') return sum > 0 ? 'sheet' : null
  if (from === 'top') return sum < 0 ? 'story' : null
  return null
}

/** Which edges of a scroll window have rows beyond them. Two pixels of slack: rows land on fractions of a pixel. */
export function moreEdges(scrollTop: number, clientHeight: number, scrollHeight: number): { above: boolean; below: boolean } {
  return { above: scrollTop > 2, below: scrollTop + clientHeight < scrollHeight - 2 }
}

/** A box by its edges, as `getBoundingClientRect` gives it. */
export interface Edges {
  top: number
  bottom: number
  left: number
  right: number
}

/**
 * The inset that clips an open node's panel down to the node it opens from,
 * in px from each of the panel's edges: the movement starts there and ends
 * at 0, so the panel grows out of its node and folds back to the node's own
 * size. Never negative: a node outside the panel starts from the nearest edge.
 */
export function nodeClip(node: Edges, panel: Edges): Edges {
  const height = panel.bottom - panel.top
  const width = panel.right - panel.left
  const top = Math.min(Math.max(node.top - panel.top, 0), height)
  const bottom = Math.min(Math.max(panel.bottom - node.bottom, 0), height - top)
  const left = Math.min(Math.max(node.left - panel.left, 0), width)
  const right = Math.min(Math.max(panel.right - node.right, 0), width - left)
  return { top, bottom, left, right }
}
