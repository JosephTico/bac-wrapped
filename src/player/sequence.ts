import type { WrappedData } from '../insights/types'
import type { StepDirection, StoryDefinition } from '../stories/types'

/** The stories that play for this data, in registry order. */
export function playableStories(stories: readonly StoryDefinition[], data: WrappedData): StoryDefinition[] {
  return stories.filter((story) => story.available(data) && !story.skip?.(data))
}

/**
 * Seconds of a story's own length for this data: its animations and the time
 * to read it. The player stays `FINALE_S` longer. `Infinity` never advances.
 */
export function storyDuration(story: Pick<StoryDefinition, 'duration'>, data: WrappedData): number {
  return typeof story.duration === 'function' ? story.duration(data) : story.duration
}

/**
 * The finale: how long a story stays after its own length has run, in
 * seconds. Nothing moves any more, so the next arrow pulses to say the
 * person can go on, and at its end the player goes on by itself.
 */
export const FINALE_S = 10

/** The order a clashing theme looks for a replacement in. */
export const THEME_CYCLE = ['fluor', 'cobalt', 'tomato', 'mandarin', 'jade', 'guava'] as const

/**
 * The theme each story is shown in. A story whose theme equals the one shown
 * before it (the stories between them were skipped) takes the next theme in
 * `THEME_CYCLE` that differs from both of its neighbours.
 */
export function resolveThemes(themes: readonly string[]): string[] {
  const shown: string[] = []
  themes.forEach((theme, index) => {
    const before = shown[index - 1]
    if (theme !== before) {
      shown.push(theme)
      return
    }
    const after = themes[index + 1]
    const start = THEME_CYCLE.indexOf(theme as (typeof THEME_CYCLE)[number])
    const replacement = THEME_CYCLE.map((_, offset) => THEME_CYCLE[(start + 1 + offset) % THEME_CYCLE.length]).find(
      (candidate) => candidate !== before && candidate !== after,
    )
    shown.push(replacement ?? theme)
  })
  return shown
}

export interface Position {
  index: number
  /** Bumped on every visit, restarts included; drives `StorySlotState.epoch`. */
  epoch: number
}

export type Move = StepDirection

/** A new visit: to another story, or the same one again from its start. */
export function visit(position: Position, index: number): Position {
  return { index, epoch: position.epoch + 1 }
}

/**
 * The visit after the feed has landed on `index`. Landing back on the story
 * being visited (a peek at a neighbour, a quick turn there and back) is the
 * same visit and returns `position` itself: the story goes on from where it
 * was, with its progress, its hold and its stop. Only the settled story is
 * active; every other panel is kept at its start, so a turn never shows a
 * story somewhere a later activation would have to rewind it from.
 */
export function landOn(position: Position, index: number): Position {
  return index === position.index ? position : visit(position, index)
}

/**
 * The story a next/previous goes to. `next` on the last story goes nowhere
 * (null); `previous` on the first returns the first, which restarts it.
 */
export function stepTarget(index: number, direction: Move, count: number): number | null {
  if (direction === 'next') return index < count - 1 ? index + 1 : null
  return Math.max(0, index - 1)
}

/*
 * The feed: one full-frame panel per story, side by side in a horizontal
 * scroller. `offset` is the scroller's `scrollLeft` and `width` one panel's
 * width, in px.
 */

/** Rounding noise in `scrollLeft`, as a fraction of a panel, that still counts as aligned. */
const ALIGNED = 0.002

const clampIndex = (index: number, count: number) => Math.min(Math.max(index, 0), count - 1)

/** The story more than half in view: where a turn that ends here lands. */
export function indexAt(offset: number, width: number, count: number): number {
  return width > 0 ? clampIndex(Math.round(offset / width), count) : 0
}

/** True when one panel fills the scrollport exactly: the scroller has landed on a story. */
export function isAligned(offset: number, width: number): boolean {
  if (width <= 0) return true
  const at = offset / width
  return Math.abs(at - Math.round(at)) < ALIGNED
}

/**
 * The two stories the feed shows at an offset and how much of the second is
 * in view, 0–1: what the chrome's ink is mixed by, so it is wholly a story's
 * own only while that story fills the frame.
 */
export function inView(offset: number, width: number, count: number): { from: number; to: number; share: number } {
  if (width <= 0 || count <= 0) return { from: 0, to: 0, share: 0 }
  const at = Math.min(Math.max(offset / width, 0), count - 1)
  const from = Math.floor(at)
  return { from, to: clampIndex(from + 1, count), share: at - from }
}

/** The `scrollLeft` that lands on a story. */
export function offsetOf(index: number, width: number): number {
  return index * width
}

/**
 * The visit a story control holds: the `epoch` of the position in which the
 * person activated a control inside the story, or null. While it matches
 * the current position the auto-advance clock stays stopped; every move
 * bumps the epoch, so leaving and coming back is a fresh visit that runs.
 */
export type VisitHold = number | null

export function isVisitHeld(hold: VisitHold, position: Position): boolean {
  return hold === position.epoch
}

/** How long the active story stays stopped before the next arrow asks for the tap. */
export const OFFER_NEXT_AFTER_MS = 5000

/** What the player knows about the active story when it decides whether the story is stopped. */
export interface StopConditions {
  /** Paused with the pause control (`P`, the hidden `Pausar` key). */
  paused: boolean
  /** A control inside the story was used this visit: the hold rule. */
  visitHeld: boolean
  /** The story waits for the person: an unanswered quiz, observations still to reveal, a card turned over. */
  waiting: boolean
  /** A finger or the mouse button is still down: press-and-hold pauses only while it lasts. */
  pressing: boolean
  /** The share sheet is open: playback resumes by itself when it closes. */
  sharing: boolean
  /** The feed is between two stories. */
  turning: boolean
  /** No story follows. */
  last: boolean
}

/**
 * True when the person has stopped the active story and nothing but them
 * will start it again: they paused it, or used one of its controls. A story
 * that waits for an answer it asked for (an unanswered quiz) is not stopped
 * by them, so pausing it does not count either; using a control does. A
 * hidden tab is not an input: a story playing in a hidden tab resumes by
 * itself, and a paused one stays stopped either way.
 */
export function isStopped(c: StopConditions): boolean {
  return (c.visitHeld || (c.paused && !c.waiting)) && !c.pressing && !c.sharing && !c.turning && !c.last
}

/** The stop under way: since when, and on which visit. */
export interface Stop {
  since: number | null
  epoch: number
}

export const NO_STOP: Stop = { since: null, epoch: -1 }

/**
 * Follows the stop as conditions change. A stop keeps its start while it
 * lasts; anything that ends it, a return to playing included, forgets it, and
 * a new visit is a new stop.
 */
export function followStop(previous: Stop, stopped: boolean, epoch: number, now: number): Stop {
  if (!stopped) return previous.since === null ? previous : { since: null, epoch }
  if (previous.since !== null && previous.epoch === epoch) return previous
  return { since: now, epoch }
}

/** True once the stop has lasted `OFFER_NEXT_AFTER_MS`: the next arrow pulses. */
export function offersNext(stop: Stop, now: number): boolean {
  return stop.since !== null && now - stop.since >= OFFER_NEXT_AFTER_MS
}

/** Stories whose content is mounted: the one playing and its neighbours. The rest paint their ground only. */
export function mountedIndices(index: number, count: number): number[] {
  return [index - 1, index, index + 1].filter((i) => i >= 0 && i < count)
}

/** Two moves closer together than this are browsing: the person is looking for a story, not watching one. */
export const QUICK_MOVE_MS = 700
/** How long the browsing label stays once the feed has landed and no move follows. */
export const BROWSE_LINGER_MS = 700

/**
 * True when a move the person makes is quick browsing: it starts while the
 * feed is still turning, or within `QUICK_MOVE_MS` of their last turn
 * starting or landing. A first move, and one after a pause, is not.
 */
export function isQuickMove(previousAt: number | null, now: number, turning: boolean): boolean {
  return turning || (previousAt !== null && now - previousAt < QUICK_MOVE_MS)
}

/** Whether a story carries a share bar: it has a poster and does not opt out. */
export function hasShareBar(story: Pick<StoryDefinition, 'poster' | 'shareBar'>): boolean {
  return story.poster !== undefined && story.shareBar !== false
}

/**
 * The tap zones: from under the top band (y 11%) down; the inline-start 30%
 * goes back, the rest forward. A story with a share bar keeps the bar's band
 * (below y 86%) out of them, so a tap that misses the bar does not change
 * story. One without a bar (`cover`) takes taps all the way down, where its
 * own label asks for them.
 */
export function tapMove(x: number, y: number, width: number, height: number, shareBand = true): Move | null {
  if (y < height * 0.11 || (shareBand && y > height * 0.86)) return null
  return x < width * 0.3 ? 'previous' : 'next'
}
