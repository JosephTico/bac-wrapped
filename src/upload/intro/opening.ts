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

/** The wordmark stays alone this long before the page forms, counted from the page's first paint when the code arrived late. */
export const STAGE_MS = 1800
/** The most a late start takes off the stage: the wordmark and the hand still get their moment. */
const LATE_MAX_MS = 700
/** From the wordmark leaving the middle to the page being all there. */
export const SETTLE_MS = 900

/** How long the stage lasts, given when the first frame was painted and the time now, both in ms from the start of the navigation. */
export function stageLength(firstPaint: number, now: number): number {
  return STAGE_MS - Math.min(LATE_MAX_MS, Math.max(0, now - firstPaint))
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
