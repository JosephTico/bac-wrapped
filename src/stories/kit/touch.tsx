import { useContext, useEffect, useRef, useSyncExternalStore } from 'react'
import type { StoryId } from '../ids'
import { StorySlotContext } from '../types'
import { TOUCH, TOUCH_WITH_MOUSE, type TouchGesture } from './copy'

const CONTROLS = 'a[href], button, input, select, textarea, label, summary, [role="button"], [data-interactive]'

/** Stories the person has tapped something in. Kept for the session, so a label never comes back on a replay. */
const touched = new Set<StoryId>()
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function markTouched(story: StoryId): void {
  if (touched.has(story)) return
  touched.add(story)
  for (const listener of listeners) listener()
}

export interface TouchLabelProps {
  story: StoryId
  gesture: TouchGesture
  /**
   * Free ground next to the element, chosen by the story. `under-start` and
   * `above-end` hang it outside the button it is a child of, at that edge;
   * `flow` leaves it in the layout where it is written.
   */
  place?: 'under-start' | 'above-end' | 'flow'
  /**
   * For a label written outside the element's button: what a tap on the
   * words does, which is what a tap on the element does. Inside the button
   * the tap reaches it by itself.
   */
  onTap?(): void
}

/**
 * The line that says an element can be tapped: a few words in the kit's tag
 * type and the story's ink, on bare ground next to the element, with no mark
 * and no board of its own. One per story: bring it in with `at.touch(time)`
 * once the element has arrived. The words breathe in opacity while the story
 * plays; nothing moves. A tap on the words acts on the element, either
 * because the label is written inside the element's button or through `onTap`.
 *
 * It leaves the moment the person taps any control in the story and does not
 * come back on a replay. It is decoration for assistive tech (the button's
 * own name says what it does) and is not part of any poster.
 *
 * `start` is the cover's: a swipe, with an arrow drawn before the words that
 * points the way the finger moves and drifts that way a little. With a mouse
 * and no touch screen it says what is true there, without the arrow. The
 * cover does not go on by itself, so this label asks again (`data-nudge`)
 * while the person stays on it, until they have left the cover once.
 */
export function TouchLabel({ story, gesture, place = 'under-start', onTap }: TouchLabelProps) {
  const element = useRef<HTMLSpanElement>(null)
  const done = useSyncExternalStore(subscribe, () => touched.has(story))
  const pointsAtElement = gesture !== 'start'
  const shown = !(done && pointsAtElement)
  const mouse = TOUCH_WITH_MOUSE[gesture]
  const active = useContext(StorySlotContext)?.active ?? false
  const wasActive = useRef(false)

  // Leaving the cover takes a swipe, a tap or a key: the person knows the way now.
  useEffect(() => {
    if (!pointsAtElement && wasActive.current && !active) markTouched(story)
    wasActive.current = active
  }, [active, pointsAtElement, story])

  useEffect(() => {
    const root = element.current?.closest('.kit-story')
    if (!root || !pointsAtElement) return
    const onClick = (event: Event) => {
      // Once the tap has reached its button: the label is the tap's target when it is tapped itself, and must still be there.
      if (event.target instanceof Element && event.target.closest(CONTROLS)) setTimeout(() => markTouched(story), 0)
    }
    root.addEventListener('click', onClick, true)
    return () => root.removeEventListener('click', onClick, true)
  }, [story, pointsAtElement, shown])

  if (!shown) return null
  return (
    <span
      ref={element}
      className="kit-touch"
      data-touch
      data-place={place}
      data-nudge={!pointsAtElement && !done ? '' : undefined}
      // Outside a button the player would take the tap for "next": this keeps it, and `onTap` passes it on.
      data-interactive={onTap ? '' : undefined}
      onClick={onTap}
      aria-hidden="true"
    >
      {/* The label's own opacity is the timeline's fade-in; the breathing is these spans'. */}
      <span className="kit-touch-words" data-input={mouse ? 'touch' : undefined}>
        {gesture === 'start' && (
          <svg className="kit-touch-arrow" viewBox="0 0 24 24">
            <path d="M21 12H3M9 6l-6 6 6 6" />
          </svg>
        )}
        {TOUCH[gesture]}
      </span>
      {mouse && (
        <span className="kit-touch-words" data-input="mouse">
          {mouse}
        </span>
      )}
    </span>
  )
}
