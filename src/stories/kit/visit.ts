import { useContext, useState } from 'react'
import { StorySlotContext } from '../types'

/**
 * State that lasts one visit to a story: it goes back to `initial` when the
 * story stops being current or plays again from the start, so a card turned
 * over or a board left open does not hold the clock the next time the story
 * plays.
 */
export function useVisitState<T>(initial: T): [T, (value: T) => void] {
  const slot = useContext(StorySlotContext)
  // A replay starts a new visit with a new epoch.
  const visit = slot?.active ? slot.epoch : -1
  const [state, setState] = useState(initial)
  const [seen, setSeen] = useState(visit)
  if (seen !== visit) {
    setSeen(visit)
    setState(initial)
  }
  return [state, setState]
}

/**
 * The hold rule. Using a control inside a story holds the visit: the clock
 * stops until the person moves on, because a card that turns or a row that
 * opens can be turned back and opened again, and they are still looking.
 *
 * A one-way control is the exception: an answer, a reveal that cannot be
 * undone. Once it is used nothing is left to tap, so it never holds; the
 * story keeps the clock stopped with `waiting` for as long as it needs the
 * person, and lets it run when they are done.
 */
export const ONE_WAY = 'data-one-way'

/** Spread on a one-way control, or on the element that wraps several: `<div role="radiogroup" {...oneWay}>`. */
export const oneWay = { [ONE_WAY]: '' } as const

/** Whether using this story control holds the visit. The player asks before it stops the clock. */
export function holdsVisit(control: Pick<Element, 'closest'>): boolean {
  return control.closest(`[${ONE_WAY}]`) === null
}
