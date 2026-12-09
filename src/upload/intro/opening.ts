/**
 * The opening: the page's first few seconds, full screen. Only the red board,
 * the livery and the wordmark show; a hand of story boards is dealt across;
 * then the wordmark travels to its place in the header, the hand gathers
 * into the preview's board, and the form arrives.
 *
 * It plays once per load of the upload page and is remembered in this
 * module only: nothing is written to storage. `index.html` draws its first
 * frame and marks the loads that have none (`data-no-opening`: the privacy
 * page, the links that open the player).
 */

import { useSyncExternalStore } from 'react'

/** `stage`: only the wordmark and the hand show. `settle`: the page forms. null: over, or never played. The page cannot be reached until it is over. */
export type OpeningPhase = 'stage' | 'settle' | null

function plays(): boolean {
  if (typeof document === 'undefined' || typeof matchMedia !== 'function') return false
  if (document.documentElement.hasAttribute('data-no-opening')) return false
  // Reduced motion: no opening, the page as it is.
  return !matchMedia('(prefers-reduced-motion: reduce)').matches
}

let phase: OpeningPhase = plays() ? 'stage' : null
const listeners = new Set<() => void>()

export const getOpeningPhase = (): OpeningPhase => phase

export function setOpeningPhase(next: OpeningPhase): void {
  if (phase === next) return
  phase = next
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useOpeningPhase(): OpeningPhase {
  return useSyncExternalStore(subscribe, getOpeningPhase)
}

/** From the wordmark leaving the middle to the page being all there. */
export const SETTLE_MS = 900
/** The most names the wordmark runs through: what the stage has time for. The CSS has a rule for each. */
export const RUN_MOST = 7

/** The wordmark has landed and been read: the run starts here, ms from the page's mount. */
const RUN_AT_MS = 600
/** A name in the middle of the run stays this long; the first and the last a little longer. */
const NAME_MS = 175
const EDGE_MS = 200
/** `BAC` is back for this long before the page forms. */
const BACK_MS = 430
/** The stage when there is no run, and the shortest it is ever cut to. */
const PLAIN_MS = 1800
const SHORTEST_MS = 1100
/** The code is always a little behind the first paint: this much is not lateness. */
const GRACE_MS = 250
/** The most a late start takes off the stage. */
const LATE_MAX_MS = 700

const runLength = (names: number) => (names === 0 ? 0 : names === 1 ? EDGE_MS : 2 * EDGE_MS + (names - 2) * NAME_MS)

/** The opening's times, in ms from the page's mount. */
export interface OpeningPlan {
  /** When each name of the run shows, and for how long. Fewer than asked when the code arrived late. */
  names: { at: number; for: number }[]
  /** When `BAC` is back. null with no run. */
  back: number | null
  /** When the page starts to form. */
  stage: number
}

/**
 * The plan for a run of `count` names, when the code started `late` ms after
 * the first paint. Lateness is paid back with names first, the last ones,
 * and only then with the time `BAC` stands before the page forms.
 */
export function openingPlan(count: number, late: number): OpeningPlan {
  let over = Math.min(LATE_MAX_MS, Math.max(0, late - GRACE_MS))
  let shown = Math.min(count, RUN_MOST)
  while (shown > 0 && over > 0) {
    over -= runLength(shown) - runLength(shown - 1)
    shown -= 1
  }
  let at = RUN_AT_MS
  const names = Array.from({ length: shown }, (_, index) => {
    const step = { at, for: index === 0 || index === shown - 1 ? EDGE_MS : NAME_MS }
    at += step.for
    return step
  })
  const whole = count === 0 ? PLAIN_MS : at + BACK_MS
  return { names, back: shown > 0 ? at : null, stage: Math.max(SHORTEST_MS, whole - Math.max(0, over)) }
}

/**
 * Where the wordmark stands on the stage: in the middle of the screen, a
 * third of the way down, as large as the screen takes. Returns the move and
 * the scale that take it there from its place in the header (`mark`).
 */
export function stagePlace(
  mark: { x: number; y: number; width: number; height: number },
  screen: { width: number; height: number },
): { x: number; y: number; scale: number } {
  const margin = Math.min(screen.width * 0.06, 48)
  const scale = Math.max(1, Math.min((screen.width - 2 * margin) / mark.width, (screen.height * 0.3) / mark.height, 2.4))
  return {
    x: screen.width / 2 - (mark.x + mark.width / 2),
    y: screen.height * 0.34 - (mark.y + mark.height / 2),
    scale,
  }
}
