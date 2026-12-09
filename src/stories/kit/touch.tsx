import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { StoryId } from '../ids'
import { TOUCH, type TouchGesture } from './copy'

/** After tapping in this many stories the person knows the gesture: the label keeps its mark and drops its words. */
const LEARNED_AFTER = 2
const CONTROLS = 'a[href], button, input, select, textarea, label, summary, [role="button"]'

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
   * Where it sits on the element it is a child of, half over that edge like
   * a sticker on it. `flow` is for the one label that points at no element
   * (`cover`): it stays in the layout where it is written.
   */
  corner?: 'top-end' | 'bottom-end' | 'bottom-start' | 'flow'
}

/**
 * The floating label that says an element can be tapped. One per story, on
 * the first thing worth tapping: render it inside that element's button (a
 * `<Flip>`'s children, or the button itself), so tapping the label is tapping
 * the element, and bring it in with `at.touch(time)` once the element has
 * arrived. It breathes while it waits.
 *
 * It leaves the moment the person taps any control in the story and does not
 * come back on a replay. Once they have tapped in two stories it goes quiet:
 * the mark alone, without words. It is decoration for assistive tech (the
 * button's own name says what it does) and is not part of any poster.
 */
export function TouchLabel({ story, gesture, corner = 'bottom-end' }: TouchLabelProps) {
  const element = useRef<HTMLSpanElement>(null)
  const done = useSyncExternalStore(subscribe, () => touched.has(story))
  const learned = useSyncExternalStore(subscribe, () => touched.size >= LEARNED_AFTER)
  const pointsAtElement = corner !== 'flow'

  useEffect(() => {
    const root = element.current?.closest('.kit-story')
    if (!root || !pointsAtElement) return
    const onClick = (event: Event) => {
      // Once the tap has reached its button: the label is the tap's target when it is tapped itself, and must still be there.
      if (event.target instanceof Element && event.target.closest(CONTROLS)) setTimeout(() => markTouched(story), 0)
    }
    root.addEventListener('click', onClick, true)
    return () => root.removeEventListener('click', onClick, true)
  }, [story, pointsAtElement, done])

  if (done && pointsAtElement) return null
  const quiet = learned && pointsAtElement
  return (
    <span ref={element} className="kit-touch" data-touch data-corner={corner} data-quiet={quiet || undefined} aria-hidden="true">
      <span className="kit-touch-mark" />
      {!quiet && <span className="kit-touch-words">{TOUCH[gesture]}</span>}
    </span>
  )
}
